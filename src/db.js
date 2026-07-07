import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

// A "pool" reuses a handful of open DB connections instead of opening
// a brand new one for every request — much faster and is the standard
// pattern for any Node app talking to Postgres.
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle Postgres client', err);
});
