/**
 * Creates one approved franchise with an ACTIVE agreement, hidden from super-admin lists.
 *
 * Usage (from ipabackend root):
 *   node scripts/create-hidden-franchise.cjs
 */

require('dotenv').config();

const { Client } = require('pg');
const bcrypt = require('bcrypt');
const { uuidv7 } = require('uuidv7');

const BCRYPT_ROUNDS = 10;

function state2FromNormalized(normalized) {
  const padded =
    normalized.length >= 2
      ? normalized.slice(0, 2)
      : `${normalized}X`.slice(0, 2).padEnd(2, 'X');
  return padded === 'FR' ? 'FX' : padded;
}

function generateFranchiseId(state, pincode) {
  const normalizedState = state.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const state2 = state2FromNormalized(normalizedState);
  const digits = String(pincode ?? '').replace(/\D/g, '');
  const pin3 =
    digits.length >= 3 ? digits.slice(-3) : digits.padStart(3, '0');
  return `FR-REG-${state2}-${pin3}-${uuidv7()}`;
}

async function main() {
  const suffix = Date.now().toString().slice(-6);
  const email = `hidden-fr${suffix}@test.local`;
  const passwordPlain = 'HiddenFr123!';
  const state = 'Tamil Nadu';
  const pincode = '600001';
  const franchiseId = generateFranchiseId(state, pincode);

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

  const programRes = await client.query(
    `INSERT INTO program (name, code, "isActive", "createdAt", "updatedAt")
     VALUES ($1, $2, true, NOW(), NOW())
     RETURNING id`,
    [`Hidden Test Program ${suffix}`, `HT${suffix.slice(-4)}`],
  );
  const programId = programRes.rows[0].id;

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

  console.log('\n=== HIDDEN TEST FRANCHISE CREDENTIALS ===');
  console.log(`Email:        ${email}`);
  console.log(`Password:     ${passwordPlain}`);
  console.log(`Franchise ID: ${franchiseId}`);
  console.log('Login URL:    http://localhost:3000/franchisee/login');
  console.log('(Hidden from super-admin franchise list)');
  console.log('==========================================\n');
}

main().catch(async (err) => {
  console.error(err);
  process.exit(1);
});
