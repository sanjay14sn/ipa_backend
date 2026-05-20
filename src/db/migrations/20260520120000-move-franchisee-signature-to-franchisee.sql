-- Migration: 20260520120000-move-franchisee-signature-to-franchisee
-- Franchisee signature is now stored on the franchisee row, not per-agreement.
-- Each franchisee uploads once; subsequent agreement signings are timestamp-only confirmations.

ALTER TABLE franchisee ADD COLUMN IF NOT EXISTS "franchiseeSignature" VARCHAR(255) NULL;

ALTER TABLE agreements DROP COLUMN IF EXISTS "franchiseeSignature";

ALTER TABLE ci_agreements DROP COLUMN IF EXISTS "franchiseeSignature";
