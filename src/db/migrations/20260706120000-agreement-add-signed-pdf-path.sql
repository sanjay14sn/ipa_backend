-- Migration: 20260706120000-agreement-add-signed-pdf-path
-- Stores the repo-relative path (under uploads/) of the Schedule-B PDF
-- rendered once at signing time. This stored file is the canonical signed
-- artifact: the signature-audit `documentHashAfter` is the SHA-256 of these
-- exact bytes, and the download endpoints serve them verbatim. NULL for
-- agreements signed before PDFs were persisted (downloads fall back to a
-- live render) and for unsigned agreements.

ALTER TABLE agreements
  ADD COLUMN IF NOT EXISTS "signedPdfPath" VARCHAR(512) NULL;
