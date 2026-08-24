BEGIN;

ALTER TABLE franchise_competitions
  ADD COLUMN IF NOT EXISTS "franchiseClosingDate" DATE;

COMMIT;
