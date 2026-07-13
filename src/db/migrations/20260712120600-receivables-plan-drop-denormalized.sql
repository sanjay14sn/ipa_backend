-- Migration: 20260712120600-receivables-plan-drop-denormalized
-- Partner-flow revamp step 5d: receivable plans are anchored on agreementId alone.
-- The denormalized franchiseId/franchiseeId copies and the sourceType/sourceId
-- pair (always 'agreement' / String(agreementId), each with its own UNIQUE) are
-- dropped — party resolution goes through the agreements join. The temp legacy
-- audit column from the CI absorption is also dropped.

BEGIN;

ALTER TABLE receivable_plans DROP CONSTRAINT IF EXISTS receivable_plans_source_unique;
ALTER TABLE receivable_plans DROP CONSTRAINT IF EXISTS "receivable_plans_franchiseId_fkey";
ALTER TABLE receivable_plans DROP CONSTRAINT IF EXISTS "receivable_plans_franchiseeId_fkey";

ALTER TABLE receivable_plans
  DROP COLUMN IF EXISTS "sourceType",
  DROP COLUMN IF EXISTS "sourceId",
  DROP COLUMN IF EXISTS "franchiseId",
  DROP COLUMN IF EXISTS "franchiseeId";

ALTER TABLE receivable_items DROP COLUMN IF EXISTS "legacyCiReceivableId";

CREATE INDEX IF NOT EXISTS idx_receivable_plans_agreement_standing
  ON receivable_plans ("agreementId", standing);

COMMIT;
