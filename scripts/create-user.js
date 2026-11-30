#!/usr/bin/env node
// Buat/update akun pengurus (1 akun per OPD) untuk login form Laporan Manual.
// Usage: node scripts/create-user.js <username> <password> <opd_code> [--replace]
//   --replace  update password & OPD kalau username sudah ada
require('dotenv').config();
const crypto = require('crypto');
const { Pool } = require('pg');

const hashPassword = pw => {
  const salt = crypto.randomBytes(16).toString('hex');
  return `scrypt:${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
};

(async () => {
  const [,, username, password, opdCode, flag] = process.argv;
  if (!username || !password || !opdCode) {
    console.error('Usage: node scripts/create-user.js <username> <password> <opd_code> [--replace]');
    process.exit(2);
  }
  const opds = require('../OPDHerman.json');
  if (!opds.some(o => o.PBSubk === opdCode)) {
    console.error(`OPD tidak dikenal: ${opdCode}`);
    process.exit(2);
  }
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL belum di-set.');
    process.exit(2);
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS users (
      username TEXT PRIMARY KEY,
      password_hash TEXT NOT NULL,
      opd_code TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    if (flag === '--replace') {
      const r = await pool.query(
        'UPDATE users SET password_hash = $1, opd_code = $2 WHERE username = $3',
        [hashPassword(password), opdCode, username]
      );
      if (!r.rowCount) {
        console.error(`Username ${username} tidak ada. Jalankan tanpa --replace untuk membuat baru.`);
        process.exit(1);
      }
      console.log(`User ${username} diperbarui (OPD: ${opdCode}).`);
    } else {
      const exists = await pool.query('SELECT 1 FROM users WHERE username = $1', [username]);
      if (exists.rows.length) {
        console.error(`Username ${username} sudah ada. Pakai --replace untuk update.`);
        process.exit(1);
      }
      await pool.query(
        'INSERT INTO users (username, password_hash, opd_code) VALUES ($1, $2, $3)',
        [username, hashPassword(password), opdCode]
      );
      console.log(`User ${username} dibuat untuk OPD ${opdCode}.`);
    }
  } finally {
    await pool.end();
  }
})().catch(e => { console.error(e); process.exit(1); });
