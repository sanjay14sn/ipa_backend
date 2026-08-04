/**
 * Backfill missing student_level_certificates child rows.
 *
 * Why: certificate issuance mints one child cert per template attached to the
 * level (certificate_template_levels). Levels with an empty pool silently
 * produce ZERO child rows, in two flows:
 *   - "stuck-request": franchisee requested a certificate (progression
 *     certificateStatus = PENDING) but no children were created, so the
 *     request never appears in the admin list and cannot be approved.
 *   - "history-import": existing-student enrollment with previous-level
 *     history (progression created COMPLETED alongside the student row) was
 *     supposed to mint ISSUED certs immediately and minted nothing.
 *
 * This script creates the missing children as PENDING so the standard admin
 * approve flow (which renders the PDF, emails the student, and advances the
 * student where applicable) can finish the job. For history-import rows it
 * also flips the progression's certificateStatus NONE -> PENDING.
 *
 * Prerequisite: attach templates to the affected levels first (admin UI ->
 * level -> certificate templates). Candidates whose level still has no active
 * attached template are reported as BLOCKED and skipped.
 *
 * IMPORTANT — approval order: approve a student's backfilled certificates in
 * level order (lowest displayOrder first). Approving a level advances the
 * student to that level's nextLevelId, so approving an old level AFTER a
 * newer one would regress the student's current level.
 *
 * Idempotent: existing (progressionId, certificateTemplateId) pairs are
 * never touched. Dry-run by default.
 *
 * Usage (from IPA-back root):
 *   node scripts/backfill-certificate-children.cjs             # dry-run
 *   node scripts/backfill-certificate-children.cjs --apply     # write
 *   node scripts/backfill-certificate-children.cjs --ids 71,72 # limit to progressions
 *
 * DB env: DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_NAME, DB_SSL
 */

require('dotenv').config();

const { Client } = require('pg');

function parseArgs(argv) {
  const args = { apply: false, ids: null };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--apply') args.apply = true;
    else if (argv[i] === '--ids') {
      const raw = argv[++i] || '';
      args.ids = raw
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      if (!args.ids.length) {
        console.error('[backfill] --ids requires a comma-separated list of progression ids');
        process.exit(1);
      }
    } else {
      console.error(`[backfill] unknown argument: ${argv[i]}`);
      process.exit(1);
    }
  }
  return args;
}

async function main() {
  const { apply, ids } = parseArgs(process.argv);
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
  console.log(`[backfill] connected to ${process.env.DB_NAME} (${apply ? 'APPLY' : 'dry-run'})`);

  try {
    // ------------------------------------------------------------------
    // 1. Candidate progressions
    // ------------------------------------------------------------------
    const idFilter = ids ? 'AND slp.id = ANY($1)' : '';
    const params = ids ? [ids] : [];
    const { rows: candidates } = await client.query(
      `SELECT
         slp.id,
         slp."studentId",
         slp."levelId",
         slp.status,
         slp."certificateStatus",
         slp."certificateRequestDate",
         slp."completedAt",
         slp.marks,
         slp."instructorId",
         slp."createdBy",
         s.name AS "studentName",
         s.code AS "studentCode",
         l.name AS "levelName",
         l."displayOrder",
         CASE
           WHEN slp."certificateStatus" = 'PENDING' THEN 'stuck-request'
           ELSE 'history-import'
         END AS "class"
       FROM student_level_progressions slp
       JOIN students s ON s.id = slp."studentId"
       JOIN levels l ON l.id = slp."levelId"
       WHERE (
           slp."certificateStatus" = 'PENDING'
           OR (
             slp.status = 'COMPLETED'
             AND slp."certificateStatus" = 'NONE'
             AND s.existing = true
             AND slp."levelId" <> s."levelId"
             AND ABS(EXTRACT(EPOCH FROM (slp."createdAt" - s."createdAt"))) < 60
           )
         )
         ${idFilter}
       ORDER BY slp."studentId" ASC, l."displayOrder" ASC`,
      params,
    );
    console.log(`[backfill] ${candidates.length} candidate progression(s)`);
    if (!candidates.length) return;

    const progressionIds = candidates.map((c) => c.id);
    const levelIds = [...new Set(candidates.map((c) => c.levelId))];

    // ------------------------------------------------------------------
    // 2. Active templates attached to each candidate level
    // ------------------------------------------------------------------
    const { rows: attachedRows } = await client.query(
      `SELECT ctl."levelId", ctl."certificateTemplateId", ct.name
       FROM certificate_template_levels ctl
       JOIN certificate_template ct ON ct.id = ctl."certificateTemplateId"
       WHERE ctl."levelId" = ANY($1) AND ct."isActive" = true`,
      [levelIds],
    );
    const templatesByLevel = new Map();
    for (const row of attachedRows) {
      if (!templatesByLevel.has(row.levelId)) templatesByLevel.set(row.levelId, []);
      templatesByLevel.get(row.levelId).push(row);
    }

    // ------------------------------------------------------------------
    // 3. Existing children (never touched)
    // ------------------------------------------------------------------
    const { rows: existingChildren } = await client.query(
      `SELECT "progressionId", "certificateTemplateId"
       FROM student_level_certificates
       WHERE "progressionId" = ANY($1)`,
      [progressionIds],
    );
    const existingPairs = new Set(
      existingChildren.map((r) => `${r.progressionId}:${r.certificateTemplateId}`),
    );

    // ------------------------------------------------------------------
    // 4. Plan
    // ------------------------------------------------------------------
    const inserts = []; // { candidate, template }
    const flips = []; // history-import progressions to set PENDING
    const blocked = []; // level has no active attached template

    for (const c of candidates) {
      const templates = templatesByLevel.get(c.levelId) || [];
      if (!templates.length) {
        blocked.push(c);
        continue;
      }
      const missing = templates.filter(
        (t) => !existingPairs.has(`${c.id}:${t.certificateTemplateId}`),
      );
      if (!missing.length) continue; // already has all children
      for (const t of missing) inserts.push({ candidate: c, template: t });
      if (c.class === 'history-import') flips.push(c);
    }

    for (const c of blocked) {
      console.warn(
        `[backfill] BLOCKED progression ${c.id} (${c.studentCode} ${c.studentName}, ` +
          `level "${c.levelName}", ${c.class}): no active template attached to level ${c.levelId} — attach one and re-run`,
      );
    }

    if (!inserts.length) {
      console.log('[backfill] nothing to do — no missing children for attachable levels');
      return;
    }

    console.log(`[backfill] plan: ${inserts.length} PENDING child cert(s), ${flips.length} progression flip(s) NONE->PENDING`);
    for (const { candidate: c, template: t } of inserts) {
      const requestDate = c.certificateRequestDate || c.completedAt || new Date();
      console.log(
        `[backfill]   progression ${c.id} [${c.class}] ${c.studentCode} ${c.studentName} — ` +
          `level "${c.levelName}" x template ${t.certificateTemplateId} "${t.name}" ` +
          `(marks ${c.marks ?? '—'}, requestDate ${new Date(requestDate).toISOString().slice(0, 10)})`,
      );
    }

    if (!apply) {
      console.log('[backfill] dry-run complete — re-run with --apply to write');
      return;
    }

    // ------------------------------------------------------------------
    // 5. Apply
    // ------------------------------------------------------------------
    await client.query('BEGIN');

    for (const { candidate: c, template: t } of inserts) {
      await client.query(
        `INSERT INTO student_level_certificates
           ("progressionId", "certificateTemplateId", "studentId", "levelId",
            "instructorId", "certificateStatus", "certificateRequestDate",
            marks, "createdBy", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, 'PENDING', $6, $7, $8, now(), now())`,
        [
          c.id,
          t.certificateTemplateId,
          c.studentId,
          c.levelId,
          c.instructorId,
          c.certificateRequestDate || c.completedAt || new Date(),
          c.marks,
          c.createdBy,
        ],
      );
    }

    for (const c of flips) {
      await client.query(
        `UPDATE student_level_progressions
         SET "certificateStatus" = 'PENDING',
             "certificateRequestDate" = COALESCE("certificateRequestDate", "completedAt", now()),
             "updatedAt" = now()
         WHERE id = $1 AND "certificateStatus" = 'NONE'`,
        [c.id],
      );
    }

    await client.query('COMMIT');
    console.log(
      `[backfill] done: inserted ${inserts.length} PENDING cert(s), flipped ${flips.length} progression(s). ` +
        'Approve them in the admin portal — lowest level first per student.',
    );
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
