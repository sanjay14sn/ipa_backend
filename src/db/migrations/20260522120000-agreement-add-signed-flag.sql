-- Migration: 20260522120000-agreement-add-signed-flag
-- Adds the `signed` boolean column to `agreements`. This is an independent
-- column from `status` that tracks whether the franchisee has applied a
-- signature (either via "Use existing signature" or by uploading a new one).
--
-- After this migration:
--   - `signed=true, status=Approved` is valid (signed but not yet paid)
--   - `signed=true, status=Valid`    is valid (signed + paid)
--   - `signed=false, status=Valid`   should be impossible (linkPayment guards)
--
-- Backfill rule: any agreement that previously reached `Signed` status, or
-- has a non-null `franchiseeSignedAt`, is treated as signed=true.

ALTER TABLE agreements
  ADD COLUMN IF NOT EXISTS "signed" BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE agreements
   SET "signed" = TRUE
 WHERE status = 'Signed'
    OR "franchiseeSignedAt" IS NOT NULL;
