-- Migration: 20260616120200-certificate-template-name-drop-stream
-- Moves certificate_template from "one active per program/stream" to a named POOL
-- of many templates per program. Adds the admin-facing `name`, drops the stream
-- coupling (streamId + its FK/index), and discards all existing templates so the
-- pool starts empty (per product decision: certificates are re-uploaded fresh and
-- attached to levels via certificate_template_levels).
--
-- The DELETE + ADD COLUMN are guarded behind a first-run check (absence of `name`)
-- so re-running this migration cannot wipe templates uploaded after it first ran.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'certificate_template' AND column_name = 'name'
  ) THEN
    DELETE FROM certificate_template;
    ALTER TABLE certificate_template ADD COLUMN "name" VARCHAR NOT NULL;
  END IF;
END $$;

-- Drop the stream coupling added by 20260611120100-certificate-template-add-stream-id.
DROP INDEX IF EXISTS idx_cert_template_stream;
ALTER TABLE certificate_template
  DROP CONSTRAINT IF EXISTS fk_cert_template_stream;
ALTER TABLE certificate_template
  DROP COLUMN IF EXISTS "streamId";
