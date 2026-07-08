-- Migration: 20260708120500-franchise-name-partial-unique
-- F8 (rejected applicant can never reapply): franchise.name was globally
-- unique, so a Rejected application burned its name forever. Replace the
-- plain unique with a partial unique index scoped to non-Rejected rows —
-- rejected applications keep their historical name but no longer block a
-- fresh application from re-using it. The model-level @Unique on
-- franchise.name is removed in the same change; the application-level check
-- is FranchiseRepository.findByNameExcludingRejected.
--
-- The sync()-created constraint is named franchise_name_unique (verified in
-- both DB dumps); DROP ... IF EXISTS on both a constraint and an index of
-- that name covers environments where it materialized either way.

BEGIN;

ALTER TABLE franchise DROP CONSTRAINT IF EXISTS franchise_name_unique;
DROP INDEX IF EXISTS franchise_name_unique;

CREATE UNIQUE INDEX IF NOT EXISTS franchise_name_active_unique
  ON franchise (name)
  WHERE status != 'Rejected';

COMMIT;
