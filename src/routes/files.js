import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { s3, BUCKET } from '../s3.js';
import { pool } from '../db.js';

const router = express.Router();

// TEMPORARY: there's no auth yet (that's Phase 3), so every file is
// attributed to this one fake user for now. We'll replace this with the
// real logged-in user's id once JWT auth is added.
const TEMP_USER_ID = '00000000-0000-0000-0000-000000000001';

/**
 * POST /files/upload/init
 * Body: { file_name: string, size_bytes: number }
 *
 * Does NOT receive the file itself. It just decides where the file
 * *will* live in S3 and hands back a short-lived signed URL that the
 * client will PUT the raw bytes to, directly, without going through
 * this server.
 */
router.post('/upload/init', async (req, res) => {
  try {
    const { file_name, size_bytes } = req.body;

    if (!file_name || !size_bytes) {
      return res.status(400).json({ error: 'file_name and size_bytes are required' });
    }

    const fileId = uuidv4();
    const s3Key = `users/${TEMP_USER_ID}/${fileId}/${file_name}`;

    const command = new PutObjectCommand({
      Bucket: BUCKET,
      Key: s3Key,
    });

    // expiresIn is in seconds. 900 = 15 minutes to actually perform the upload.
    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 900 });

    res.json({
      file_id: fileId,
      s3_key: s3Key,
      upload_url: uploadUrl,
    });
  } catch (err) {
    console.error('upload/init failed:', err);
    res.status(500).json({ error: 'Failed to create upload URL' });
  }
});

/**
 * POST /files/upload/complete
 * Body: { file_id, file_name, s3_key, size_bytes, file_hash? }
 *
 * Called by the client AFTER it has successfully PUT the file bytes to
 * the upload_url from /upload/init. This is what actually writes the
 * metadata row — the file doesn't officially "exist" in our system
 * until this call succeeds.
 */
router.post('/upload/complete', async (req, res) => {
  try {
    const { file_id, file_name, s3_key, size_bytes, file_hash } = req.body;

    if (!file_id || !file_name || !s3_key || !size_bytes) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const result = await pool.query(
      `INSERT INTO files (id, user_id, file_name, s3_key, file_hash, size_bytes)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [file_id, TEMP_USER_ID, file_name, s3_key, file_hash || null, size_bytes]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('upload/complete failed:', err);
    res.status(500).json({ error: 'Failed to save file metadata' });
  }
});

/**
 * GET /files
 * Lists all files belonging to the current (fake, for now) user.
 */
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, file_name, size_bytes, created_at
       FROM files WHERE user_id = $1
       ORDER BY created_at DESC`,
      [TEMP_USER_ID]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('list files failed:', err);
    res.status(500).json({ error: 'Failed to list files' });
  }
});

/**
 * GET /files/:id/download
 * Looks up the file's S3 key, then returns a short-lived signed GET URL.
 * The actual bytes are fetched by the client directly from S3, not
 * proxied through this server.
 */
router.get('/:id/download', async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(`SELECT * FROM files WHERE id = $1`, [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'File not found' });
    }

    const file = result.rows[0];
    const command = new GetObjectCommand({
      Bucket: BUCKET,
      Key: file.s3_key,
    });

    const downloadUrl = await getSignedUrl(s3, command, { expiresIn: 900 });

    res.json({ download_url: downloadUrl, file_name: file.file_name });
  } catch (err) {
    console.error('download failed:', err);
    res.status(500).json({ error: 'Failed to generate download URL' });
  }
});

export default router;
