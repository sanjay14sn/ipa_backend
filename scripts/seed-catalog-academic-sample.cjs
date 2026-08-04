/**
 * Upserts academic-catalog rows from a legacy export, all attached to the
 * program identified by PROGRAM_ID below:
 *   - stream              (Stream model, table stream)
 *   - ci_training_levels  (CITrainingLevel model, table ci_training_levels)
 *   - levels              (Level model, table levels)
 *   - stream_transitions  (StreamTransition model, table stream_transitions)
 *
 * Column mapping follows Sequelize models under:
 *   src/modules/academic-catalog/infrastructure/persistence/
 *
 * Stream export column order: id, name, description, isActive, createdBy, updatedBy,
 * createdAt, updatedAt, programId, minAge, maxAge, displayOrder.
 *
 * The legacy export hardcoded programId = 1; every row is re-pointed to
 * PROGRAM_ID at insert time, so set PROGRAM_ID to the program you created.
 *
 * Prerequisites:
 *   - program row with id = PROGRAM_ID exists
 *
 * Usage (from ipa-new root):
 *   node scripts/seed-catalog-academic-sample.cjs
 *
 * DB env: DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_NAME
 */

require('dotenv').config();

const { Client } = require('pg');

const PROGRAM_ID = 2;

const STREAMS = [
  [
    1,
    'Elementary',
    null,
    true,
    1,
    1,
    '2026-05-10 22:49:43.777+05:30',
    '2026-05-10 22:49:49.853+05:30',
    PROGRAM_ID,
    5,
    8,
    1,
  ],
  [
    2,
    'Regular',
    null,
    true,
    1,
    1,
    '2026-05-10 22:50:00.514+05:30',
    '2026-05-10 22:50:00.514+05:30',
    PROGRAM_ID,
    null,
    null,
    2,
  ],
  [
    3,
    'Grandmaster',
    null,
    true,
    1,
    1,
    '2026-05-10 22:50:10.333+05:30',
    '2026-05-10 22:50:10.333+05:30',
    PROGRAM_ID,
    null,
    null,
    3,
  ],
];

const CI_TRAINING_LEVELS = [
  [1, PROGRAM_ID, 'Level 1', 'CL1', null, 1, 1500.0, 100, 40, null, null, false, 1, true, 1, 1, '2026-05-10 22:54:00.373+05:30', '2026-05-10 22:54:00.373+05:30'],
  [2, PROGRAM_ID, 'Level 2', 'CL2', null, 1, 1500.0, 100, 40, null, null, false, 2, true, 1, 1, '2026-05-10 22:55:05.205+05:30', '2026-05-10 22:55:05.205+05:30'],
  [3, PROGRAM_ID, 'Level 3', 'CL3', null, 1, 1500.0, 100, 40, null, null, false, 3, true, 1, 1, '2026-05-10 22:55:17.295+05:30', '2026-05-10 22:55:17.295+05:30'],
  [4, PROGRAM_ID, 'Level 4', 'CL4', null, 1, 1500.0, 100, 40, null, null, false, 4, true, 1, 1, '2026-05-10 22:55:33.487+05:30', '2026-05-10 22:55:33.487+05:30'],
  [5, PROGRAM_ID, 'Level 5', 'CL5', null, 1, 1500.0, 100, 40, null, null, false, 5, true, 1, 1, '2026-05-10 22:56:32.187+05:30', '2026-05-10 22:57:22.808+05:30'],
  [6, PROGRAM_ID, 'Level 6', 'CL6', null, 1, 1500.0, 100, 40, null, null, false, 6, true, 1, 1, '2026-05-10 22:56:40.298+05:30', '2026-05-10 22:57:12.453+05:30'],
  [7, PROGRAM_ID, 'Level 7', 'CL7', null, 1, 1500.0, 100, 40, null, null, false, 7, true, 1, 1, '2026-05-10 22:56:47.353+05:30', '2026-05-10 22:57:06.009+05:30'],
  [8, PROGRAM_ID, 'Level 8', 'CL8', null, 1, 1500.0, 100, 40, null, null, false, 8, true, 1, 1, '2026-05-10 22:56:59.429+05:30', '2026-05-10 22:56:59.429+05:30'],
  [9, PROGRAM_ID, 'Level 9', 'CL9', null, 1, 1500.0, 100, 40, null, null, false, 9, true, 1, 1, '2026-05-10 22:57:35.367+05:30', '2026-05-10 22:57:35.367+05:30'],
  [10, PROGRAM_ID, 'Level 10', 'CL10', null, 1, 1500.0, 100, 40, null, null, false, 10, true, 1, 1, '2026-05-10 22:57:46.156+05:30', '2026-05-10 22:57:46.156+05:30'],
  [11, PROGRAM_ID, 'Grand Level 1', 'CGML1', null, 1, 0.0, 100, 40, null, null, false, 11, true, 1, 1, '2026-05-10 22:58:36.096+05:30', '2026-05-10 22:58:36.096+05:30'],
  [12, PROGRAM_ID, 'Grand Level 2', 'CGML2', null, 1, 0.0, 100, 40, null, null, false, 12, true, 1, 1, '2026-05-10 22:58:51.224+05:30', '2026-05-10 22:58:51.224+05:30'],
  [13, PROGRAM_ID, 'Grand Level 3', 'CGML3', null, 1, 0.0, 100, 40, null, null, false, 13, true, 1, 1, '2026-05-10 22:59:03.197+05:30', '2026-05-10 22:59:03.197+05:30'],
];

/**
 * Level rows (export order): id, streamId, programId, name, code, totalMarks, passMark,
 * displayOrder, durationInMonths, isActive, createdBy, updatedBy, createdAt, updatedAt,
 * ciTrainingLevelId (FK into ci_training_levels; grand-master ladder uses CGML ids).
 */
const LEVELS = [
  [1, 1, 1, 'Level 1', 'EL1', 100, 80, 1, 4, true, 1, 1, '2026-05-10 22:50:26.053+05:30', '2026-05-11 12:05:27.934+05:30', 1],
  [2, 1, 1, 'Level 2', 'EL2', 100, 40, 2, 3, true, 1, 1, '2026-05-10 22:50:33.284+05:30', '2026-05-11 11:43:15.72+05:30', 2],
  [3, 1, 1, 'Level 3', 'EL3', 100, 40, 3, 3, true, 1, 1, '2026-05-10 22:50:39.903+05:30', '2026-05-10 22:59:40.424+05:30', 3],
  [4, 1, 1, 'Level 4', 'EL4', 100, 40, 4, 3, true, 1, 1, '2026-05-10 22:50:47.511+05:30', '2026-05-10 22:59:56.213+05:30', 4],
  [5, 1, 1, 'Level 5', 'EL5', 100, 40, 5, 3, true, 1, 1, '2026-05-10 22:50:53.188+05:30', '2026-05-10 23:00:05.935+05:30', 5],
  [6, 1, 1, 'Level 6', 'EL6', 100, 40, 6, 3, true, 1, 1, '2026-05-10 22:51:00.929+05:30', '2026-05-10 23:00:18.886+05:30', 6],
  [7, 2, 1, 'Level 1', 'RL1', 100, 40, 1, 4, true, 1, 1, '2026-05-10 22:51:06.056+05:30', '2026-05-13 22:18:50.43+05:30', 1],
  [8, 2, 1, 'Level 2', 'RL2', 100, 40, 2, 3, true, 1, 1, '2026-05-10 22:51:16.823+05:30', '2026-05-10 22:59:30.43+05:30', 2],
  [9, 2, 1, 'Level 3', 'RL3', 100, 40, 3, 3, true, 1, 1, '2026-05-10 22:51:28.225+05:30', '2026-05-10 22:59:40.424+05:30', 3],
  [10, 2, 1, 'Level 4', 'RL4', 100, 40, 4, 3, true, 1, 1, '2026-05-10 22:51:36.08+05:30', '2026-05-10 22:59:56.213+05:30', 4],
  [11, 2, 1, 'Level 5', 'RL5', 100, 40, 5, 3, true, 1, 1, '2026-05-10 22:51:41.512+05:30', '2026-05-10 23:00:05.935+05:30', 5],
  [12, 2, 1, 'Level 6', 'RL6', 100, 40, 6, 3, true, 1, 1, '2026-05-10 22:51:47.324+05:30', '2026-05-10 23:00:18.886+05:30', 6],
  [13, 2, 1, 'Level 7', 'RL7', 100, 40, 7, 3, true, 1, 1, '2026-05-10 22:51:53.79+05:30', '2026-05-10 23:00:25.991+05:30', 7],
  [14, 2, 1, 'Level 8', 'RL8', 100, 40, 8, 3, true, 1, 1, '2026-05-10 22:52:00.855+05:30', '2026-05-10 23:00:35.888+05:30', 8],
  [15, 2, 1, 'Level 9', 'RL9', 100, 40, 9, 3, true, 1, 1, '2026-05-10 22:52:07.316+05:30', '2026-05-10 23:00:44.248+05:30', 9],
  [16, 2, 1, 'Level 10', 'RL10', 100, 40, 10, 3, true, 1, 1, '2026-05-10 22:52:12.419+05:30', '2026-05-10 23:00:51.142+05:30', 10],
  [17, 3, 1, 'Level 1', 'GML1', 100, 40, 1, 3, true, 1, 1, '2026-05-10 22:52:21.992+05:30', '2026-05-10 23:00:56.507+05:30', 11],
  [18, 3, 1, 'Level 2', 'GML2', 100, 40, 2, 3, true, 1, 1, '2026-05-10 22:52:29.933+05:30', '2026-05-10 23:01:03.138+05:30', 12],
  [19, 3, 1, 'Level 3', 'GML3', 100, 40, 3, 3, true, 1, 1, '2026-05-10 22:52:38.487+05:30', '2026-05-10 23:01:09.969+05:30', 13],
];

const STREAM_TRANSITIONS = [
  [1, PROGRAM_ID, 1, 2, 6, 1, 1, '2026-05-10 22:53:04.734+05:30', '2026-05-10 22:53:04.734+05:30'],
];

const UPSERT_STREAM = `
INSERT INTO stream (
  id, name, description, "isActive", "createdBy", "updatedBy", "createdAt", "updatedAt",
  "programId", "minAge", "maxAge", "displayOrder"
) VALUES ($1,$2,$3,$4,$5,$6,$7::timestamptz,$8::timestamptz,$9,$10,$11,$12)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  "isActive" = EXCLUDED."isActive",
  "createdBy" = EXCLUDED."createdBy",
  "updatedBy" = EXCLUDED."updatedBy",
  "createdAt" = EXCLUDED."createdAt",
  "updatedAt" = EXCLUDED."updatedAt",
  "programId" = EXCLUDED."programId",
  "minAge" = EXCLUDED."minAge",
  "maxAge" = EXCLUDED."maxAge",
  "displayOrder" = EXCLUDED."displayOrder"
`;

const UPSERT_CI = `
INSERT INTO ci_training_levels (
  id, "programId", name, code, description, "durationInDays", fee,
  "theoryTotalMarks", "theoryPassMark", "practicalTotalMarks", "practicalPassMark",
  "practicalMarksRequired", "displayOrder", "isActive", "createdBy", "updatedBy",
  "createdAt", "updatedAt"
) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::timestamptz,$18::timestamptz)
ON CONFLICT (id) DO UPDATE SET
  "programId" = EXCLUDED."programId",
  name = EXCLUDED.name,
  code = EXCLUDED.code,
  description = EXCLUDED.description,
  "durationInDays" = EXCLUDED."durationInDays",
  fee = EXCLUDED.fee,
  "theoryTotalMarks" = EXCLUDED."theoryTotalMarks",
  "theoryPassMark" = EXCLUDED."theoryPassMark",
  "practicalTotalMarks" = EXCLUDED."practicalTotalMarks",
  "practicalPassMark" = EXCLUDED."practicalPassMark",
  "practicalMarksRequired" = EXCLUDED."practicalMarksRequired",
  "displayOrder" = EXCLUDED."displayOrder",
  "isActive" = EXCLUDED."isActive",
  "createdBy" = EXCLUDED."createdBy",
  "updatedBy" = EXCLUDED."updatedBy",
  "createdAt" = EXCLUDED."createdAt",
  "updatedAt" = EXCLUDED."updatedAt"
`;

const UPSERT_LEVEL = `
INSERT INTO levels (
  id, "streamId", "programId", name, code, "totalMarks", "passMark", "displayOrder",
  "durationInMonths", "isActive", "createdBy", "updatedBy", "createdAt", "updatedAt",
  "ciTrainingLevelId"
) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::timestamptz,$14::timestamptz,$15)
ON CONFLICT (id) DO UPDATE SET
  "streamId" = EXCLUDED."streamId",
  "programId" = EXCLUDED."programId",
  name = EXCLUDED.name,
  code = EXCLUDED.code,
  "totalMarks" = EXCLUDED."totalMarks",
  "passMark" = EXCLUDED."passMark",
  "displayOrder" = EXCLUDED."displayOrder",
  "durationInMonths" = EXCLUDED."durationInMonths",
  "isActive" = EXCLUDED."isActive",
  "createdBy" = EXCLUDED."createdBy",
  "updatedBy" = EXCLUDED."updatedBy",
  "createdAt" = EXCLUDED."createdAt",
  "updatedAt" = EXCLUDED."updatedAt",
  "ciTrainingLevelId" = EXCLUDED."ciTrainingLevelId"
`;

const UPSERT_TRANSITION = `
INSERT INTO stream_transitions (
  id, "programId", "fromStreamId", "toStreamId", "toLevelDisplayOrder",
  "createdBy", "updatedBy", "createdAt", "updatedAt"
) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::timestamptz,$9::timestamptz)
ON CONFLICT (id) DO UPDATE SET
  "programId" = EXCLUDED."programId",
  "fromStreamId" = EXCLUDED."fromStreamId",
  "toStreamId" = EXCLUDED."toStreamId",
  "toLevelDisplayOrder" = EXCLUDED."toLevelDisplayOrder",
  "createdBy" = EXCLUDED."createdBy",
  "updatedBy" = EXCLUDED."updatedBy",
  "createdAt" = EXCLUDED."createdAt",
  "updatedAt" = EXCLUDED."updatedAt"
`;

async function assertProgram(client) {
  const prog = await client.query('SELECT id FROM program WHERE id = $1', [PROGRAM_ID]);
  if (prog.rows.length === 0) {
    throw new Error(`Program id ${PROGRAM_ID} not found. Create the program before running this seeder.`);
  }
}

async function bumpSequences(client) {
  const tables = ['stream', 'ci_training_levels', 'levels', 'stream_transitions'];
  for (const table of tables) {
    const rel = `public.${table}`;
    await client.query(
      `SELECT setval(
        pg_get_serial_sequence($1::text, 'id'),
        (SELECT COALESCE(MAX(id), 1) FROM ${rel}),
        true
      )`,
      [rel],
    );
  }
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

  await assertProgram(client);

  await client.query('BEGIN');
  try {
    for (const row of STREAMS) {
      await client.query(UPSERT_STREAM, row);
    }
    console.log(`Upserted ${STREAMS.length} stream rows.`);

    for (const row of CI_TRAINING_LEVELS) {
      await client.query(UPSERT_CI, row);
    }
    console.log(`Upserted ${CI_TRAINING_LEVELS.length} ci_training_levels rows.`);

    for (const row of LEVELS) {
      // Export order: id, streamId, programId, ... — re-point programId (idx 2)
      // to the target program; the legacy export hardcoded it to 1.
      const normalized = [...row];
      normalized[2] = PROGRAM_ID;
      await client.query(UPSERT_LEVEL, normalized);
    }
    console.log(`Upserted ${LEVELS.length} levels rows.`);

    for (const row of STREAM_TRANSITIONS) {
      await client.query(UPSERT_TRANSITION, row);
    }
    console.log(`Upserted ${STREAM_TRANSITIONS.length} stream_transitions rows.`);

    await bumpSequences(client);

    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  }

  await client.end();
  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
