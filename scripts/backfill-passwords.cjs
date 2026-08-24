require('dotenv').config();
const { Client } = require('pg');

async function main() {
  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || '1234',
    database: process.env.DB_NAME || 'ipa_new',
    ssl: process.env.DB_SSL !== 'false' ? { rejectUnauthorized: false } : false,
  });

  await client.connect();
  
  try {
    const { rows } = await client.query('SELECT id FROM students WHERE password IS NULL');
    console.log(`Found ${rows.length} students without a password. Updating...`);
    
    let updated = 0;
    for (const row of rows) {
      const password = Math.random().toString(36).slice(-8);
      await client.query('UPDATE students SET password = $1 WHERE id = $2', [password, row.id]);
      updated++;
    }
    console.log(`Successfully backfilled passwords for ${updated} students.`);
  } finally {
    await client.end();
  }
}

main().catch(console.error);
