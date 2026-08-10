/**
 * Repair stranded CI training-session assignments.
 *
 * Why: `adminForceSetCompletion` used to mark `ci_training` rows completed
 * without touching their open `ci_training_assignments` rows. A CI who was
 * already WAITING/ASSIGNED on a session for a level the admin force-completed
 * is left with an open assignment that can never be resolved:
 *   - recording marks throws INVALID_STATE "Training already completed",
 *     so the session's Complete Session flow fails forever;
 *   - the CI portal derives level status assignment-first, so the level
 *     renders as incomplete everywhere on the CI side.
 * The service fix (cancel open assignments during force-completion) prevents
 * new occurrences; this script sweeps the rows already stranded.
 *
 * What it does:
 *   1. Cancels every WAITING/ASSIGNED assignment whose training row is
 *      already completed (status -> CANCELLED, matching what the service
 *      writes when it supersedes an open assignment).
 *   2. Re-labels completed `ci_training` rows still carrying a stale
 *      WAITING/ASSIGNED `additionalDetails` to COMPLETED.
 *
 * Idempotent: both steps match only broken rows; a second run is a no-op.
 * Dry-run by default.
 *
 * Usage (from IPA-back root):
 *   node scripts/repair-stranded-training-assignments.cjs               # dry-run
 *   node scripts/repair-stranded-training-assignments.cjs --apply       # write
 *   node scripts/repair-stranded-training-assignments.cjs --instructors 12,34
 *
 * DB env: DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_NAME, DB_SSL
 */

require('dotenv').config();

const { Client } = require('pg');

function parseArgs(argv) {
  const args = { apply: false, instructors: null };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--apply') args.apply = true;
    else if (argv[i] === '--instructors') {
      const raw = argv[++i] || '';
      args.instructors = raw
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      if (!args.instructors.length) {
        console.error('[repair] --instructors requires a comma-separated list of instructor ids');
        process.exit(1);
      }
    } else {
      console.error(`[repair] unknown argument: ${argv[i]}`);
      process.exit(1);
    }
  }
  return args;
}

async function main() {
  const { apply, instructors } = parseArgs(process.argv);
  const sslEnabled = process.env.DB_SSL === 'true';
  const client = new Client({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 5432,
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: sslEnabled ? { rejectUnauthorized: false } : false,
  });
  await client.connect();
  console.log(`[repair] connected to ${process.env.DB_NAME} (${apply ? 'APPLY' : 'dry-run'})`);

  try {
    const instructorFilter = instructors ? `AND a."instructorId" = ANY($1)` : '';
    const params = instructors ? [instructors] : [];

    // ------------------------------------------------------------------
    // 1. Open assignments whose training is already completed.
    // ------------------------------------------------------------------
    const stranded = await client.query(
      `SELECT a.id,
              a."instructorId",
              a."trainingId",
              a."trainingLevelId",
              a.status,
              a."sessionId",
              s."sessionDate",
              s.status AS "sessionStatus"
         FROM ci_training_assignments a
         JOIN ci_training t ON t.id = a."trainingId"
         LEFT JOIN ci_training_sessions s ON s.id = a."sessionId"
        WHERE a.status IN ('WAITING', 'ASSIGNED')
          AND t."isCompleted" = true
          ${instructorFilter}
        ORDER BY a.id`,
      params,
    );

    console.log(`[repair] stranded open assignments: ${stranded.rowCount}`);
    for (const row of stranded.rows) {
      console.log(
        `  assignment ${row.id} (${row.status}) instructor=${row.instructorId} ` +
          `training=${row.trainingId} level=${row.trainingLevelId} ` +
          `session=${row.sessionId ?? '-'} (${row.sessionDate ?? 'no date'}, ${row.sessionStatus ?? '-'})`,
      );
    }

    // ------------------------------------------------------------------
    // 2. Completed trainings still labeled with a stale open state.
    // ------------------------------------------------------------------
    const trainingFilter = instructors ? `AND t."instructorId" = ANY($1)` : '';
    const staleLabels = await client.query(
      `SELECT t.id, t."instructorId", t."trainingLevelId", t."additionalDetails"
         FROM ci_training t
        WHERE t."isCompleted" = true
          AND t."additionalDetails" IN ('WAITING', 'ASSIGNED')
          ${trainingFilter}
        ORDER BY t.id`,
      params,
    );

    console.log(`[repair] completed trainings with stale WAITING/ASSIGNED label: ${staleLabels.rowCount}`);
    for (const row of staleLabels.rows) {
      console.log(
        `  training ${row.id} instructor=${row.instructorId} level=${row.trainingLevelId} ` +
          `additionalDetails=${row.additionalDetails}`,
      );
    }

    if (!apply) {
      console.log('[repair] dry-run complete — re-run with --apply to write');
      return;
    }

    await client.query('BEGIN');

    if (stranded.rowCount > 0) {
      const cancelled = await client.query(
        `UPDATE ci_training_assignments
            SET status = 'CANCELLED',
                "updatedBy" = NULL,
                "updatedAt" = NOW()
          WHERE id = ANY($1)
            AND status IN ('WAITING', 'ASSIGNED')`,
        [stranded.rows.map((r) => r.id)],
      );
      console.log(`[repair] cancelled ${cancelled.rowCount} assignments`);
    }

    if (staleLabels.rowCount > 0) {
      const relabelled = await client.query(
        `UPDATE ci_training
            SET "additionalDetails" = 'COMPLETED',
                "updatedAt" = NOW()
          WHERE id = ANY($1)
            AND "isCompleted" = true`,
        [staleLabels.rows.map((r) => r.id)],
      );
      console.log(`[repair] relabelled ${relabelled.rowCount} trainings to COMPLETED`);
    }

    await client.query('COMMIT');
    console.log('[repair] done');
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // no open transaction in the dry-run path
    }
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('[repair] failed:', err);
  process.exit(1);
});
