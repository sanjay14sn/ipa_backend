-- Migration: 20260712120900-students-backfill-enrolled-agreement
-- Partner-flow revamp step 6b: resolve each student's (franchiseId, programId)
-- to its governing agreement — current ACTIVE wins, then SUSPENDED/APPROVED,
-- then the latest historical row. Students whose pair never had an agreement
-- stay NULL (admin-visible orphans; dry-run R5 found 0 on current data).

BEGIN;

WITH ranked AS (
  SELECT s.id AS student_id, a.id AS agreement_id,
         ROW_NUMBER() OVER (
           PARTITION BY s.id
           ORDER BY (a.status = 'ACTIVE') DESC,
                    (a.status IN ('SUSPENDED','APPROVED')) DESC,
                    a."activatedAt" DESC NULLS LAST,
                    a.id DESC) AS rn
  FROM students s
  JOIN agreements a
    ON a."franchiseId" = s."franchiseId"
   AND a."programId"   = s."programId"
   AND a.kind IN ('FRANCHISE','PROGRAM'))
UPDATE students s SET "enrolledAgreementId" = r.agreement_id
FROM ranked r
WHERE r.student_id = s.id AND r.rn = 1 AND s."enrolledAgreementId" IS NULL;

-- orphan report (deploy log; not an error)
DO $$
DECLARE orphans INT;
BEGIN
  SELECT count(*) INTO orphans FROM students WHERE "enrolledAgreementId" IS NULL;
  RAISE NOTICE 'students-backfill-enrolled-agreement: % orphan students (no agreement for their franchise+program)', orphans;
END $$;

COMMIT;
