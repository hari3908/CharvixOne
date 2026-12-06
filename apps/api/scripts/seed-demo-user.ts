import { promisify } from 'node:util';
import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { Pool } from 'pg';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../');
dotenv.config({ path: resolve(root, '.env') });

if (process.env.NODE_ENV === 'production' && !process.env.DEMO_USER_PASSWORD) {
  throw new Error('Set DEMO_USER_PASSWORD explicitly before seeding a production database.');
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is required in the project .env file.');
}

const email = (process.env.DEMO_USER_EMAIL ?? 'demo@charvix.one').trim().toLowerCase();
const password = process.env.DEMO_USER_PASSWORD ?? 'CharvixDemo!2026';
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  throw new Error('DEMO_USER_EMAIL must be a valid email address.');
}
if (password.length < 12 || password.length > 128) {
  throw new Error('DEMO_USER_PASSWORD must be between 12 and 128 characters.');
}

const scrypt = promisify(scryptCallback);
const salt = randomBytes(16).toString('hex');
const hash = (await scrypt(password, salt, 64)) as Buffer;
const passwordHash = `scrypt$${salt}$${hash.toString('hex')}`;
const pool = new Pool({ connectionString, options: '-c search_path=charvix_one,public', max: 1 });

try {
  const result = await pool.query(
    `INSERT INTO charvix_one.users (email, password_hash)
     VALUES ($1, $2)
     ON CONFLICT (email) DO NOTHING
     RETURNING id`,
    [email, passwordHash],
  );
  if (result.rowCount) {
    console.log(`Created demo user ${email}.`);
  } else {
    console.log(`Demo user ${email} already exists; its password was not changed.`);
  }
} finally {
  await pool.end();
}
