-- Migration: 20260611120100-certificate-template-add-stream-id
-- streamId NULL  = per-program LEVEL certificate template (existing behavior, all current rows).
-- streamId set   = STREAM completion certificate template for that stream.

ALTER TABLE certificate_template
  ADD COLUMN IF NOT EXISTS "streamId" INT NULL;

ALTER TABLE certificate_template
  DROP CONSTRAINT IF EXISTS fk_cert_template_stream;
ALTER TABLE certificate_template
  ADD CONSTRAINT fk_cert_template_stream
    FOREIGN KEY ("streamId") REFERENCES stream(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_cert_template_stream ON certificate_template ("streamId");
