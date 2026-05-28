-- Migration: 20260528120200-drop-ci-package-purchase-tables
-- Removes the four-table package/purchase system now replaced by ci_training_installments.
-- Catalog-level rows in ci_training_packages (instructorId IS NULL) and their
-- ci_training_package_levels rows are preserved — the academic-catalog module still uses them.
-- Run AFTER 20260528120100-backfill-ci-installments.sql is verified.

BEGIN;

-- 1. Drop purchase-side tables (entirely instructor-bound, no catalog rows)
DROP TABLE IF EXISTS ci_training_purchase_packages;
DROP TABLE IF EXISTS ci_training_purchases;

-- 2. Remove instructor-assigned package_level rows (instructorId IS NOT NULL packages only)
DELETE FROM ci_training_package_levels
WHERE "packageId" IN (
  SELECT id FROM ci_training_packages WHERE "instructorId" IS NOT NULL
);

-- 3. Remove instructor-assigned package rows
DELETE FROM ci_training_packages WHERE "instructorId" IS NOT NULL;

COMMIT;
