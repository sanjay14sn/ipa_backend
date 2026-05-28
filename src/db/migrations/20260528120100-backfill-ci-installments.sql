-- Migration: 20260528120100-backfill-ci-receivables
-- Converts existing instructor-specific ci_training_packages + ci_training_purchases rows
-- into ci_training_receivables rows. Catalog rows (instructorId IS NULL) are untouched.
-- Existing ci_training rows are untouched (paid/isCompleted flags preserved as-is).
-- Safe to run multiple times (ON CONFLICT DO NOTHING).

BEGIN;

WITH package_levels AS (
  -- Compute per-package level range and JSONB snapshot from ci_training_levels
  SELECT
    cpl."packageId",
    MIN(ctl."displayOrder")  AS "levelFrom",
    MAX(ctl."displayOrder")  AS "levelTo",
    jsonb_agg(
      jsonb_build_object(
        'id',           ctl.id,
        'name',         ctl.name,
        'code',         ctl.code,
        'displayOrder', ctl."displayOrder"
      ) ORDER BY ctl."displayOrder"
    ) AS "trainingLevelIds"
  FROM ci_training_package_levels cpl
  JOIN ci_training_levels ctl ON ctl.id = cpl."trainingLevelId"
  GROUP BY cpl."packageId"
),

paid_purchase AS (
  -- Find the most recent PAID purchase that contains each package
  SELECT DISTINCT ON (cpp."packageId")
    cpp."packageId",
    fp.id   AS "paymentId",
    pur."paidAt"
  FROM ci_training_purchase_packages cpp
  JOIN ci_training_purchases pur ON pur.id = cpp."purchaseId" AND pur.status = 'PAID'
  LEFT JOIN franchisee_payments fp ON fp.id = pur."paymentId"
  ORDER BY cpp."packageId", pur."paidAt" DESC
)

INSERT INTO ci_training_receivables (
  "instructorId",
  "programId",
  "receivableOrder",
  label,
  "levelFrom",
  "levelTo",
  "trainingLevelIds",
  fee,
  status,
  "paymentId",
  "paidAt",
  "createdAt",
  "updatedAt"
)
SELECT
  pkg."instructorId",
  pkg."programId",
  pkg."packageOrder"           AS "receivableOrder",
  pkg.name                     AS label,
  pl."levelFrom",
  pl."levelTo",
  pl."trainingLevelIds",
  pkg.fee,
  CASE WHEN pp."packageId" IS NOT NULL THEN 'paid' ELSE 'pending' END AS status,
  pp."paymentId",
  pp."paidAt",
  NOW()                        AS "createdAt",
  NOW()                        AS "updatedAt"
FROM ci_training_packages pkg
JOIN package_levels pl ON pl."packageId" = pkg.id
LEFT JOIN paid_purchase pp ON pp."packageId" = pkg.id
WHERE pkg."instructorId" IS NOT NULL
  AND pkg."isActive" = TRUE
ON CONFLICT ("instructorId", "receivableOrder") DO NOTHING;

-- Sanity check: receivable count must be >= active instructor package count
DO $$
DECLARE
  src_count BIGINT;
  dst_count BIGINT;
BEGIN
  SELECT COUNT(*) INTO src_count
  FROM ci_training_packages
  WHERE "instructorId" IS NOT NULL AND "isActive" = TRUE;

  SELECT COUNT(*) INTO dst_count
  FROM ci_training_receivables;

  IF dst_count < src_count THEN
    RAISE EXCEPTION
      'Backfill mismatch: % active instructor packages but only % receivable rows — aborting',
      src_count, dst_count;
  END IF;
END $$;

COMMIT;
