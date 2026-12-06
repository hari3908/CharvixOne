import { readdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { Pool } from 'pg';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../');
dotenv.config({ path: resolve(root, '.env') });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is required in the project .env file.');
}

const pool = new Pool({
  connectionString,
  options: '-c search_path=charvix_one,public',
  max: 1,
});

const migrationsDirectory = resolve(root, 'apps/api/migrations');

try {
  await pool.query('CREATE SCHEMA IF NOT EXISTS charvix_one');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS charvix_one.schema_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const migrations = (await readdir(migrationsDirectory))
    .filter((name) => /^\d+_[a-z0-9_]+\.sql$/i.test(name))
    .sort();

  for (const name of migrations) {
    const sql = await readFile(resolve(migrationsDirectory, name), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const applied = await client.query(
        'SELECT 1 FROM charvix_one.schema_migrations WHERE name = $1',
        [name],
      );
      if (applied.rowCount) {
        await client.query('COMMIT');
        continue;
      }
      await client.query(sql);
      await client.query(
        'INSERT INTO charvix_one.schema_migrations (name) VALUES ($1)',
        [name],
      );
      await client.query('COMMIT');
      console.log(`Applied migration ${name}.`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  console.log('CHARVIX ONE database migrations are up to date.');
} finally {
  await pool.end();
}
