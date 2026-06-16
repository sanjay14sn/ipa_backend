-- Migration: 20260616120000-create-program-agreement-template
-- Per-program, versioned legal agreement templates (INITIAL + RENEWAL).
--
--   - The current version per (programId, kind) is the row with isCurrent=true.
--   - Saving a new version inserts a fresh row (version+1) and demotes the
--     prior current row, so the full edit history is retained for review.
--   - programId NULL rows are the GLOBAL DEFAULT templates (seeded from the
--     source documents); programs without their own version fall back to them.

CREATE TABLE IF NOT EXISTS program_agreement_template (
  id          SERIAL      PRIMARY KEY,
  "programId" INTEGER     NULL REFERENCES program(id) ON DELETE CASCADE,
  kind        VARCHAR(16) NOT NULL,
  version     INTEGER     NOT NULL DEFAULT 1,
  content     JSONB       NOT NULL,
  "isCurrent" BOOLEAN     NOT NULL DEFAULT TRUE,
  "createdBy" INTEGER     NULL,
  "updatedBy" INTEGER     NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- At most one current version per (programId, kind). COALESCE keeps the NULL
-- (global default) programId rows unique too (NULLs are otherwise distinct).
CREATE UNIQUE INDEX IF NOT EXISTS uq_program_agreement_template_current
  ON program_agreement_template (COALESCE("programId", -1), kind)
  WHERE "isCurrent";

CREATE INDEX IF NOT EXISTS ix_program_agreement_template_lookup
  ON program_agreement_template ("programId", kind, version);
