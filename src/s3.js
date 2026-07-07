import { S3Client } from '@aws-sdk/client-s3';
import dotenv from 'dotenv';

dotenv.config();

// This client works identically against MinIO now and real AWS S3 later —
// only the .env values change, this file never does.
export const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,       // e.g. http://localhost:9000 (omit this for real AWS)
  region: process.env.S3_REGION,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY,
    secretAccessKey: process.env.S3_SECRET_KEY,
  },
  forcePathStyle: true, // required for MinIO; harmless to leave on for real S3 too
});

export const BUCKET = process.env.S3_BUCKET;
