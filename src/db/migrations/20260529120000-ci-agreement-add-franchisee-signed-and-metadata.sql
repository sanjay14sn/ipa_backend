ALTER TABLE ci_agreements
  ADD COLUMN IF NOT EXISTS "franchiseeSigned" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "metadata" JSONB NULL;

UPDATE ci_agreements
   SET "franchiseeSigned" = TRUE
 WHERE status = 'Signed' OR "franchiseeSignedAt" IS NOT NULL;
