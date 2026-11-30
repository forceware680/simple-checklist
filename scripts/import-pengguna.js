#!/usr/bin/env node
// Import akun pengurus dari Pengguna.json — username = kolom "Pengguna", OPD = kolom "PBSubK",
// password semua akun = "SIMASET" (disimpan sebagai scrypt hash).
// Upsert per username: akun baru dibuat, akun yang sudah ada di-update (password & OPD ditimpa).
// Usage: node scripts/import-pengguna.js
require('dotenv').config();
const crypto = require('crypto');
const path = require('path');
const { Pool } = require('pg');

const PASSWORD = 'SIMASET';

const hashPassword = pw => {
  const salt = crypto.randomBytes(16).toString('hex');
  return `scrypt:${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
};

(async () => {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL belum di-set.');
    process.exit(2);
  }
  const pengguna = require(path.join(__dirname, '..', 'Pengguna.json'));
  const opds = require(path.join(__dirname, '..', 'OPDHerman.json'));
  const known = new Set(opds.map(o => o.PBSubk));

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS users (
      username TEXT PRIMARY KEY,
      password_hash TEXT NOT NULL,
      opd_code TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);

    const hash = hashPassword(PASSWORD);
    let created = 0, updated = 0;
    const unknown = [];
    for (const row of pengguna) {
      const username = row.Pengguna;
      const opdCode = row.PBSubK;
      if (!username || !opdCode) { console.error('Row tidak valid di Pengguna.json:', JSON.stringify(row)); process.exit(2); }
      if (!known.has(opdCode)) unknown.push(`${username} -> ${opdCode}`);
      const r = await pool.query(`
        INSERT INTO users (username, password_hash, opd_code) VALUES ($1, $2, $3)
        ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash, opd_code = EXCLUDED.opd_code
        RETURNING (xmax = 0) AS inserted
      `, [username, hash, opdCode]);
      // (xmax = 0) = baris baru; selain itu = update
      if (r.rows[0] && r.rows[0].inserted) created++; else updated++;
    }
    console.log(`Import selesai: ${created} dibuat, ${updated} diperbarui (total ${pengguna.length}).`);
    if (unknown.length) {
      console.log('Peringatan — OPD tidak dikenal di OPDHerman.json (akun tetap dibuat, form OPD-nya tidak akan muncul di beranda):');
      unknown.forEach(u => console.log('  ' + u));
    }
  } finally {
    await pool.end();
  }
})().catch(e => { console.error(e); process.exit(1); });
