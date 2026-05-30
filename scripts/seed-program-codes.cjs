/**
 * Seeds the `code` column for programs that don't yet have one.
 *
 * Currently sets code = 'AB' for all Abacus programs.
 * Idempotent — only updates rows where code IS NULL or empty string.
 *
 * Usage (from ipa-new root):
 *   node scripts/seed-program-codes.cjs
 *
 * DB env: DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_NAME
 */

require('dotenv').config();

const { Client } = require('pg');

async function main() {
  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });

  await client.connect();
  console.log('Connected to', process.env.DB_NAME);

  try {
    // Set code=AB for all Abacus programs that don't already have a code
    const result = await client.query(
      `UPDATE program SET code = 'AB' WHERE name ILIKE '%abacus%' AND (code IS NULL OR code = '')`,
    );
    console.log(`Updated ${result.rowCount} program(s) with code=AB`);

    // List all programs and their codes for verification
    const { rows } = await client.query(`SELECT id, name, code FROM program ORDER BY id`);
    console.log('Current program codes:');
    rows.forEach(r => console.log(`  id=${r.id} name=${r.name} code=${r.code ?? '(null)'}`));
  } finally {
    await client.end();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
