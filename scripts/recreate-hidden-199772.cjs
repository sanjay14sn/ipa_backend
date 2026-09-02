/**
 * Recreates the specific approved franchise with an ACTIVE agreement for suffix 199772.
 * This restores the test user expected by seed-hidden-franchise-students.cjs.
 *
 * Usage:
 *   node scripts/recreate-hidden-199772.cjs
 */

require('dotenv').config();

const { Client } = require('pg');
const bcrypt = require('bcrypt');

const BCRYPT_ROUNDS = 10;

async function main() {
  const suffix = '199772';
  const email = `hidden-fr${suffix}@test.local`;
  const passwordPlain = 'HiddenFr123!';
  const state = 'Tamil Nadu';
  const pincode = '600001';
  const franchiseId = 'FR-REG-TA-001-01a03461-7e9c-7855-8f8b-c7759a696dc2';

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

  const passwordHash = await bcrypt.hash(passwordPlain, BCRYPT_ROUNDS);
  const phone = `+9198765${suffix}`.slice(0, 15);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 365 * 86400000);

  const terms = {
    franchiseFee: 1000,
    monthlyFee: 100,
    materialCost: 50,
    kitCost: 500,
    royalty: 0,
    ciShare: 0,
    franchiseShare: 0,
    gstFranchiseFee: false,
    gstRoyalty: false,
    gstMaterialCost: false,
    installment: false,
  };

  // Check if franchisee already exists
  const checkFranchisee = await client.query(
    'SELECT id FROM franchisee WHERE mail = $1',
    [email]
  );

  if (checkFranchisee.rows.length > 0) {
    console.log(`Franchisee ${email} already exists.`);
    await client.end();
    return;
  }

  await client.query('BEGIN');

  const franchiseeRes = await client.query(
    `INSERT INTO franchisee (name, dob, phone, mail, password, "credentialsIssuedAt", "mustChangePassword", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, false, NOW(), NOW())
     RETURNING id`,
    [`Hidden Franchisee ${suffix}`, '1990-01-01', phone, email, passwordHash, now],
  );
  const franchiseeId = franchiseeRes.rows[0].id;

  await client.query(
    `INSERT INTO franchise (id, name, type, status, city, state, pincode, "franchiseeId", "hiddenFromAdminList", "createdAt", "updatedAt")
     VALUES ($1, $2, 'Regular', 'Approved', 'Chennai', $3, $4, $5, true, NOW(), NOW())`,
    [franchiseId, `Hidden Test Franchise ${suffix}`, state, pincode, franchiseeId],
  );

  // Check if program exists
  const checkProgram = await client.query(
    'SELECT id FROM program WHERE name = $1',
    [`Hidden Test Program ${suffix}`]
  );

  let programId;
  if (checkProgram.rows.length > 0) {
    programId = checkProgram.rows[0].id;
    console.log(`Reusing existing program ID: ${programId}`);
  } else {
    const programRes = await client.query(
      `INSERT INTO program (name, code, "isActive", "createdAt", "updatedAt")
       VALUES ($1, $2, true, NOW(), NOW())
       RETURNING id`,
      [`Hidden Test Program ${suffix}`, `HT${suffix.slice(-4)}`],
    );
    programId = programRes.rows[0].id;
  }

  await client.query(
    `INSERT INTO agreements (
       kind, origin, status, "franchiseId", "franchiseeId", "programId",
       title, notes, tenure, "expiresAt", terms, "createdAt", "updatedAt"
     )
     VALUES ('FRANCHISE', 'NEW', 'ACTIVE', $1, $2, $3, $4, NULL, 12, $5, $6::jsonb, NOW(), NOW())`,
    [
      franchiseId,
      franchiseeId,
      programId,
      `Hidden test agreement ${suffix}`,
      expiresAt,
      JSON.stringify(terms),
    ],
  );

  await client.query('COMMIT');
  await client.end();

  console.log('\n=== HIDDEN TEST FRANCHISE 199772 RECREATED ===');
  console.log(`Email:        ${email}`);
  console.log(`Password:     ${passwordPlain}`);
  console.log(`Franchise ID: ${franchiseId}`);
  console.log('==============================================\n');
}

main().catch(async (err) => {
  console.error(err);
  process.exit(1);
});
