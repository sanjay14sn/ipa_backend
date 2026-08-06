/**
 * Ensures a dev admin exists: name "admin", password "1234" (bcrypt-hashed).
 *
 * Usage (from ipa-new root):
 *   node scripts/seed-sample-admin.cjs
 *
 * DB env: DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_NAME
 */

require('dotenv').config();

const { Client } = require('pg');
const bcrypt = require('bcrypt');

const BCRYPT_ROUNDS = 10;

const SAMPLE = {
  name: 'admin',
  emailId: 'admin@ipa.local',
  phone: '0000000000',
  plainPassword: '1234',
  role: 'super',
};

async function main() {
  // This script does not just create — if an `admin` row already exists it
  // OVERWRITES that account's password with the sample one. Pointed at a
  // production .env (which it reads from the ambient environment) that is an
  // instant full compromise, so refuse outright and require an explicit
  // override for anything that is not clearly a dev database.
  if (process.env.NODE_ENV === 'production') {
    console.error(
      '[seed:admin] REFUSING to run with NODE_ENV=production. ' +
        'This script sets a known password on the super-admin account.',
    );
    process.exit(1);
  }
  if (!process.argv.includes('--force')) {
    console.error(
      `[seed:admin] REFUSING to run without --force.\n` +
        `  Target: ${process.env.DB_NAME || 'ipa_new'} @ ${process.env.DB_HOST || 'localhost'}\n` +
        `  This sets admin "${SAMPLE.name}" to the sample password, overwriting any existing one.\n` +
        `  Re-run with --force if that is genuinely what you want.`,
    );
    process.exit(1);
  }

  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || '1234',
    database: process.env.DB_NAME || 'ipa_new',
    ssl: process.env.DB_SSL !== 'false' ? { rejectUnauthorized: false } : false,
  });

  await client.connect();
  console.log('Connected to', process.env.DB_NAME || 'ipa_new');

  const hash = await bcrypt.hash(SAMPLE.plainPassword, BCRYPT_ROUNDS);

  const { rows } = await client.query('SELECT id FROM admin WHERE name = $1', [
    SAMPLE.name,
  ]);

  if (rows.length > 0) {
    await client.query(
      `UPDATE admin
       SET password = $1, "updatedAt" = NOW()
       WHERE name = $2`,
      [hash, SAMPLE.name],
    );
    console.log(`Updated admin "${SAMPLE.name}" password (bcrypt).`);
  } else {
    await client.query(
      `INSERT INTO admin (name, "emailId", phone, password, role, "isActive", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, true, NOW(), NOW())`,
      [SAMPLE.name, SAMPLE.emailId, SAMPLE.phone, hash, SAMPLE.role],
    );
    console.log(`Created admin "${SAMPLE.name}" / password "${SAMPLE.plainPassword}" (dev only).`);
  }

  await client.end();
  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
