/**
 * Seeds 3 students for the hidden test franchise (199772).
 *
 * Usage:
 *   node scripts/seed-hidden-franchise-students.cjs
 */

require('dotenv').config();

const { Client } = require('pg');

const FRANCHISE_ID = 'FR-REG-TA-001-01a03461-7e9c-7855-8f8b-c7759a696dc2';
const FRANCHISE_ROLL = 772;

const STUDENTS = [
  {
    name: 'Hidden Student One',
    mobile: '9876519971',
    password: 'HiddenStu1!',
    sex: 'Male',
    dateOfBirth: '2015-03-10',
  },
  {
    name: 'Hidden Student Two',
    mobile: '9876519972',
    password: 'HiddenStu2!',
    sex: 'Female',
    dateOfBirth: '2015-06-15',
  },
  {
    name: 'Hidden Student Three',
    mobile: '9876519973',
    password: 'HiddenStu3!',
    sex: 'Male',
    dateOfBirth: '2015-09-20',
  },
];

function pad(n, width) {
  const s = String(n);
  return s.length >= width ? s : s.padStart(width, '0');
}

function buildStudentCode(programCode, franchiseRollCode, rollSeq) {
  return `ST/${programCode}/${franchiseRollCode}/${pad(rollSeq, 5)}`;
}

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
  console.log('Connected to', process.env.DB_NAME || 'ipa_new');

  const franchiseRes = await client.query(
    `SELECT id, name, "franchiseeId", "franchiseRoll"
     FROM franchise
     WHERE id = $1`,
    [FRANCHISE_ID],
  );
  const franchise = franchiseRes.rows[0];
  if (!franchise) {
    throw new Error(`Franchise not found: ${FRANCHISE_ID}`);
  }

  const agreementRes = await client.query(
    `SELECT id, "programId"
     FROM agreements
     WHERE "franchiseId" = $1 AND status = 'ACTIVE'
     ORDER BY id DESC
     LIMIT 1`,
    [FRANCHISE_ID],
  );
  const agreement = agreementRes.rows[0];
  if (!agreement) {
    throw new Error('No ACTIVE agreement found for hidden franchise');
  }

  const programRes = await client.query(
    'SELECT id, code FROM program WHERE id = $1',
    [agreement.programId],
  );
  const program = programRes.rows[0];
  if (!program?.code) {
    throw new Error(`Program ${agreement.programId} missing code`);
  }

  if (franchise.franchiseRoll == null) {
    await client.query(
      'UPDATE franchise SET "franchiseRoll" = $1, "updatedAt" = NOW() WHERE id = $2',
      [FRANCHISE_ROLL, FRANCHISE_ID],
    );
    franchise.franchiseRoll = FRANCHISE_ROLL;
    console.log(`Set franchiseRoll = ${FRANCHISE_ROLL}`);
  }

  let levelRes = await client.query(
    `SELECT id FROM levels
     WHERE "programId" = $1 AND "isActive" = true
     ORDER BY "displayOrder", id
     LIMIT 1`,
    [agreement.programId],
  );

  if (levelRes.rows.length === 0) {
    const fallbackProgram = await client.query(
      `SELECT p.id, p.code
       FROM program p
       WHERE EXISTS (
         SELECT 1 FROM levels l
         WHERE l."programId" = p.id AND l."isActive" = true
       )
       ORDER BY p.id
       LIMIT 1`,
    );
    const fallback = fallbackProgram.rows[0];
    if (!fallback) {
      throw new Error('No program with active levels found');
    }

    await client.query(
      'UPDATE agreements SET "programId" = $1, "updatedAt" = NOW() WHERE id = $2',
      [fallback.id, agreement.id],
    );
    agreement.programId = fallback.id;
    program.id = fallback.id;
    program.code = fallback.code;

    levelRes = await client.query(
      `SELECT id FROM levels
       WHERE "programId" = $1 AND "isActive" = true
       ORDER BY "displayOrder", id
       LIMIT 1`,
      [agreement.programId],
    );
    console.log(
      `Linked agreement ${agreement.id} to program ${fallback.id} (${fallback.code}) for enrolment`,
    );
  }

  const levelId = levelRes.rows[0].id;
  const franchiseRollCode = pad(franchise.franchiseRoll, 3);
  const today = new Date().toISOString().slice(0, 10);
  const createdBy = franchise.franchiseeId;

  const existing = await client.query(
    `SELECT "fatherContactNo", name FROM students WHERE "franchiseId" = $1`,
    [FRANCHISE_ID],
  );
  const existingMobiles = new Set(
    existing.rows.map((row) => String(row.fatherContactNo || '').slice(-10)),
  );

  await client.query('BEGIN');

  const created = [];
  let nextRollSeq =
    (
      await client.query(
        `SELECT COALESCE(MAX("rollSeq"), 0) AS max
         FROM students
         WHERE "franchiseId" = $1`,
        [FRANCHISE_ID],
      )
    ).rows[0].max + 1;

  for (const student of STUDENTS) {
    if (existingMobiles.has(student.mobile)) {
      const row = existing.rows.find(
        (r) => String(r.fatherContactNo || '').slice(-10) === student.mobile,
      );
      created.push({
        name: row?.name || student.name,
        mobile: student.mobile,
        password: student.password,
        skipped: true,
      });
      continue;
    }

    const rollSeq = nextRollSeq++;
    const code = buildStudentCode(program.code, franchiseRollCode, rollSeq);

    const insert = await client.query(
      `INSERT INTO students (
         "franchiseId", "programId", "enrolledAgreementId", "levelId",
         name, "rollNo", code, "programCode", "franchiseCode", "rollSeq",
         sex, "dateOfBirth", existing, "fatherName", "fatherContactNo",
         status, password, "dateOfJoining", "createdBy", "createdAt", "updatedAt"
       )
       VALUES (
         $1, $2, $3, $4,
         $5, $6, $7, $8, $9, $10,
         $11, $12, false, $13, $14,
         'active', $15, $16, $17, NOW(), NOW()
       )
       RETURNING id, name, "rollNo"`,
      [
        FRANCHISE_ID,
        agreement.programId,
        agreement.id,
        levelId,
        student.name,
        code,
        code,
        program.code,
        franchiseRollCode,
        rollSeq,
        student.sex,
        student.dateOfBirth,
        `Parent of ${student.name}`,
        student.mobile,
        student.password,
        today,
        createdBy,
      ],
    );

    created.push({
      id: insert.rows[0].id,
      name: insert.rows[0].name,
      rollNo: insert.rows[0].rollNo,
      mobile: student.mobile,
      password: student.password,
      skipped: false,
    });
  }

  await client.query('COMMIT');
  await client.end();

  console.log('\n=== HIDDEN FRANCHISE STUDENT CREDENTIALS ===');
  console.log(`Franchise: ${franchise.name}`);
  console.log(`Franchise portal: hidden-fr199772@test.local / HiddenFr123!`);
  console.log('Mobile app login (parent): use Mobile + Password\n');
  for (const row of created) {
    console.log(`- ${row.name}`);
    console.log(`  Mobile:   ${row.mobile}`);
    console.log(`  Password: ${row.password}`);
    if (row.rollNo) console.log(`  Roll No:  ${row.rollNo}`);
    if (row.skipped) console.log('  (already existed — credentials unchanged)');
    console.log('');
  }
  console.log('============================================\n');
}

main().catch(async (err) => {
  console.error(err);
  process.exit(1);
});
