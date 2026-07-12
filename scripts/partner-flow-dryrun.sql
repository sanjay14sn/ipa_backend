-- Partner-flow revamp: pre-migration dry-run report (Stage 0)
-- Read-only. Run against a prod-dump restore AND the dev DB.

\echo '=== R1: duplicate LIVE agreements per (franchise, program, derived kind) — dedupe candidates ==='
WITH kinds AS (
  SELECT id, "franchiseId", "programId", status, type, "dateOfSigning", "franchiseeSignedAt", "updatedAt",
    CASE type WHEN 'NEW_FRANCHISE' THEN 'FRANCHISE' WHEN 'NEW_PROGRAM' THEN 'PROGRAM'
              WHEN 'CI_AGREEMENT' THEN 'CI'
              WHEN 'RENEWAL' THEN 'RENEWAL(resolve-via-predecessor)' END AS kind
  FROM agreements
)
SELECT "franchiseId", COALESCE("programId",-1) AS pid, kind,
       count(*) AS live_rows, array_agg(id ORDER BY id) AS ids,
       array_agg(status ORDER BY id) AS statuses
FROM kinds
WHERE status IN ('Approved','Valid','Suspended')
GROUP BY 1,2,3 HAVING count(*) > 1;

\echo '=== R1b: RENEWAL rows and their metadata predecessor link ==='
SELECT id, "franchiseId", "programId", status,
       metadata->>'renewalOfAgreementId' AS renewal_of
FROM agreements WHERE type='RENEWAL';

\echo '=== R2: duplicate LIVE ci_agreements per instructor ==='
SELECT "courseInstructorId", count(*) AS live_rows, array_agg(id ORDER BY id) AS ids,
       array_agg(status ORDER BY id) AS statuses
FROM ci_agreements
WHERE status IN ('Approved','Valid','Suspended')
GROUP BY 1 HAVING count(*) > 1;

\echo '=== R3: ci_training_receivables rows with NO ci_agreement for their instructor (M2 preflight orphans) ==='
SELECT r.id, r."instructorId", r.status
FROM ci_training_receivables r
WHERE NOT EXISTS (SELECT 1 FROM ci_agreements a WHERE a."courseInstructorId" = r."instructorId");

\echo '=== R4: Approved+signed agreements whose derived expiry window already lapsed (first-sweep candidates) ==='
SELECT id, "franchiseId", "programId", type, "expiresAt"
FROM agreements
WHERE status='Approved' AND signed = true AND "expiresAt" IS NOT NULL AND "expiresAt" <= now();

\echo '=== R5: students whose (franchise, program) pair has NO agreement at all (backfill orphans) ==='
SELECT count(*) AS orphan_students FROM students s
WHERE NOT EXISTS (
  SELECT 1 FROM agreements a
  WHERE a."franchiseId" = s."franchiseId" AND a."programId" = s."programId"
    AND a.type IN ('NEW_FRANCHISE','NEW_PROGRAM','RENEWAL'))
AND NOT EXISTS (
  -- NEW_FRANCHISE rows may carry NULL programId but cover the franchise's single original program:
  SELECT 1 FROM agreements a2
  WHERE a2."franchiseId" = s."franchiseId" AND a2."programId" IS NULL
    AND a2.type IN ('NEW_FRANCHISE','RENEWAL'));

\echo '=== R5b: student pair coverage detail (per franchise+program) ==='
SELECT s."franchiseId", s."programId", count(*) AS students,
       bool_or(a.id IS NOT NULL) AS has_exact_agreement
FROM students s
LEFT JOIN agreements a
  ON a."franchiseId" = s."franchiseId" AND a."programId" = s."programId"
 AND a.type IN ('NEW_FRANCHISE','NEW_PROGRAM','RENEWAL')
GROUP BY 1,2 ORDER BY has_exact_agreement, 1, 2;

\echo '=== R6: installment agreements lacking a receivable_template (terms backfill gaps) ==='
SELECT a.id, a.type, a."franchiseId", a."programId", a.installment
FROM agreements a
WHERE a.installment = true
  AND NOT EXISTS (SELECT 1 FROM receivable_templates t
    WHERE t."sourceDraftId" = a."franchiseId"
       OR t."sourceDraftId" = 'program:' || a."franchiseId" || ':' || a."programId");

\echo '=== R7: NULL-status agreements (M1 coercion set) ==='
SELECT count(*) AS null_status_rows FROM agreements WHERE status IS NULL;

\echo '=== R8: agreements with NULL programId by type (kind-relaxation set) ==='
SELECT type, status, count(*) FROM agreements WHERE "programId" IS NULL GROUP BY 1,2 ORDER BY 1,2;

\echo '=== R9: CI_AGREEMENT-typed rows on agreements (legacy representation) ==='
SELECT count(*) AS legacy_ci_rows FROM agreements WHERE type='CI_AGREEMENT';

\echo '=== R10: payments linked to CI receivables only via acquirerData (FK backfill set) ==='
SELECT count(*) AS json_only_links
FROM franchisee_payments fp
WHERE fp.type='CI_TRAINING_FEE' AND fp."receivableItemId" IS NULL
  AND (fp."acquirerData"->>'ciTrainingReceivableId') ~ '^[0-9]+$';
