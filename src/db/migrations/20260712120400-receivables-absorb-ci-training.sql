-- Migration: 20260712120400-receivables-absorb-ci-training
-- Partner-flow revamp step 5b: CI training money moves into the receivables
-- subsystem. One sequential plan per CI agreement; each ci_training_receivables
-- row becomes a kind='training-fee' item (paid keeps its payment FK; waived keeps
-- reason/by/at; the first pending per instructor becomes 'due', later ones
-- 'scheduled'). Payment rows gain their real receivableItemId FK (replacing the
-- acquirerData-only linkage). ci_training_receivables is then dropped.
-- Runs AFTER 20260712120100 (CI agreements exist on the unified table, statuses
-- already UPPER_SNAKE via 20260712120200); BEFORE the template drop.
-- NOTE plans still carry NOT NULL sourceType/sourceId/franchiseId/franchiseeId
-- here — populated from the agreement; those columns drop in 20260712120600.

BEGIN;

-- 0) preflight: every CI receivable row must map to a CI agreement
DO $$
DECLARE orphans INT;
BEGIN
  SELECT count(*) INTO orphans FROM ci_training_receivables r
  WHERE NOT EXISTS (SELECT 1 FROM agreements a
                    WHERE a.kind = 'CI' AND a."courseInstructorId" = r."instructorId");
  IF orphans > 0 THEN
    RAISE EXCEPTION 'ci_training_receivables: % rows have no CI agreement — resolve before migrating', orphans;
  END IF;
END $$;

-- temp audit column threading legacy ids through the move (dropped in 20260712120600)
ALTER TABLE receivable_items ADD COLUMN IF NOT EXISTS "legacyCiReceivableId" INTEGER;

-- 1) map each instructor to their governing CI agreement (live states win, else latest)
CREATE TEMP TABLE ci_agreement_map ON COMMIT DROP AS
SELECT DISTINCT ON (a."courseInstructorId")
       a."courseInstructorId" AS instructor_id, a.id AS agreement_id,
       a."franchiseId", a."franchiseeId"
FROM agreements a WHERE a.kind = 'CI'
ORDER BY a."courseInstructorId",
         (a.status IN ('APPROVED','ACTIVE','SUSPENDED')) DESC, a.id DESC;

-- 2) one sequential plan per CI agreement that has receivable rows
INSERT INTO receivable_plans
  ("agreementId", "scheduleMode", standing, "initialPayableItemId",
   "sourceType", "sourceId", "franchiseId", "franchiseeId",
   "cycleDay", "shortMonthThresholdDays", "anchorPaidAt", "holdReason",
   "completedAt", "createdAt", "updatedAt")
SELECT m.agreement_id, 'sequential',
       CASE WHEN bool_and(r.status IN ('paid','waived')) THEN 'completed' ELSE 'current' END,
       NULL,
       'agreement', m.agreement_id::text, m."franchiseId", m."franchiseeId",
       3, 7, NULL, NULL,
       CASE WHEN bool_and(r.status IN ('paid','waived'))
            THEN MAX(COALESCE(r."paidAt", r."waivedAt")) END,
       NOW(), NOW()
FROM ci_training_receivables r
JOIN ci_agreement_map m ON m.instructor_id = r."instructorId"
GROUP BY m.agreement_id, m."franchiseId", m."franchiseeId"
ON CONFLICT ("agreementId") DO NOTHING;

-- 3) items: status mapping with sequential choreography
INSERT INTO receivable_items
  ("planId", kind, "sequenceNumber", label, "principalAmount", "gstAmount",
   "payableAmount", "isGstInclusive", status, "dueAt", "paidAt", "paymentId",
   "waivedBy", "waivedAt", "waiveReason", "isInitialPayable", "sortOrder",
   metadata, "legacyCiReceivableId", "createdAt", "updatedAt")
SELECT p.id, 'training-fee', r."receivableOrder", r.label, r.fee, 0, r.fee, TRUE,
       CASE r.status
         WHEN 'paid'   THEN 'paid'
         WHEN 'waived' THEN 'waived'
         WHEN 'pending' THEN CASE WHEN r."receivableOrder" = fp.first_pending_order
                                  THEN 'due' ELSE 'scheduled' END
       END,
       NULL,
       CASE WHEN r.status = 'paid' THEN COALESCE(r."paidAt", r."updatedAt") END,
       CASE WHEN r.status = 'paid' THEN r."paymentId" END,
       r."waivedBy", r."waivedAt", r."waiveReason",
       FALSE, r."receivableOrder",
       jsonb_build_object('levelFrom', r."levelFrom", 'levelTo', r."levelTo",
                          'trainingLevelIds', r."trainingLevelIds"),
       r.id, r."createdAt", r."updatedAt"
FROM ci_training_receivables r
JOIN ci_agreement_map m ON m.instructor_id = r."instructorId"
JOIN receivable_plans p ON p."agreementId" = m.agreement_id
LEFT JOIN (SELECT "instructorId", MIN("receivableOrder") AS first_pending_order
           FROM ci_training_receivables WHERE status = 'pending'
           GROUP BY "instructorId") fp
       ON fp."instructorId" = r."instructorId";

-- 4) payments gain the real item FK
-- 4a) via the CI table's own paymentId column
UPDATE franchisee_payments fp SET "receivableItemId" = ri.id
FROM receivable_items ri
JOIN ci_training_receivables r ON r.id = ri."legacyCiReceivableId"
WHERE r."paymentId" = fp.id AND fp."receivableItemId" IS NULL;

-- 4b) any CI_TRAINING_FEE payment linked only through acquirerData JSON
UPDATE franchisee_payments fp SET "receivableItemId" = ri.id
FROM receivable_items ri
WHERE fp.type = 'CI_TRAINING_FEE' AND fp."receivableItemId" IS NULL
  AND ri."legacyCiReceivableId" IS NOT NULL
  AND (fp."acquirerData"->>'ciTrainingReceivableId') ~ '^[0-9]+$'
  AND (fp."acquirerData"->>'ciTrainingReceivableId')::int = ri."legacyCiReceivableId";

-- 5) defensive: CI agreements missing terms.trainingPlan get it from the source rows
UPDATE agreements a
SET terms = jsonb_set(COALESCE(a.terms, '{}'::jsonb), '{trainingPlan}', tp.plan)
FROM (SELECT m.agreement_id, jsonb_agg(jsonb_build_object(
        'order', r."receivableOrder", 'label', r.label,
        'levelFrom', r."levelFrom", 'levelTo', r."levelTo",
        'fee', r.fee, 'trainingLevelIds', r."trainingLevelIds")
        ORDER BY r."receivableOrder") AS plan
      FROM ci_training_receivables r
      JOIN ci_agreement_map m ON m.instructor_id = r."instructorId"
      GROUP BY m.agreement_id) tp
WHERE a.id = tp.agreement_id AND (a.terms->'trainingPlan') IS NULL;

-- 6) reconciliation gates
DO $$
DECLARE src INT; dst INT; unlinked INT;
BEGIN
  SELECT count(*) INTO src FROM ci_training_receivables;
  SELECT count(*) INTO dst FROM receivable_items WHERE "legacyCiReceivableId" IS NOT NULL;
  IF src <> dst THEN
    RAISE EXCEPTION 'ci receivable item move mismatch: % source rows, % items', src, dst;
  END IF;

  SELECT count(*) INTO unlinked FROM ci_training_receivables r
  WHERE r."paymentId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM franchisee_payments fp
    JOIN receivable_items ri ON ri.id = fp."receivableItemId"
    WHERE fp.id = r."paymentId" AND ri."legacyCiReceivableId" = r.id);
  IF unlinked > 0 THEN
    RAISE EXCEPTION 'paid CI receivables whose payment lost its item link: %', unlinked;
  END IF;
END $$;

DROP TABLE IF EXISTS ci_training_receivables;

COMMIT;
