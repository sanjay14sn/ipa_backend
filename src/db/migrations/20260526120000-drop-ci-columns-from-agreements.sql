-- Migration: 20260526120000-drop-ci-columns-from-agreements
-- Drop vestigial CI columns from the franchise `agreements` table. CI agreement
-- data has lived in the dedicated `ci_agreements` table since the post-refactor
-- split; these two columns on `agreements` have been dead-write surface area in
-- the mapper but never read by any active flow. The orphan `AgreementEntity.ciSign`
-- method and `AgreementsService.signCiAgreementAs*` are removed in the same change.

ALTER TABLE agreements DROP COLUMN IF EXISTS "ciSignature";
ALTER TABLE agreements DROP COLUMN IF EXISTS "ciSignedAt";
