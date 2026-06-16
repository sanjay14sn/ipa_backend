-- Migration: 20260616120300-create-certificate-template-levels
-- Join table attaching certificate templates (the per-program pool) to levels,
-- many-to-many. Mirrors inventory_level_templates (materials attached to a level).
-- When a student completes a level, every template attached here is issued as a
-- student_level_certificates row.

CREATE TABLE IF NOT EXISTS certificate_template_levels (
  id                      SERIAL PRIMARY KEY,
  "levelId"               INTEGER NOT NULL REFERENCES levels(id)
                          ON DELETE CASCADE ON UPDATE CASCADE,
  "certificateTemplateId" INTEGER NOT NULL REFERENCES certificate_template(id)
                          ON DELETE CASCADE ON UPDATE CASCADE,
  "displayOrder"          INTEGER,
  "createdBy"             INTEGER,
  "createdAt"             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS certificate_template_levels_level_template_unique
  ON certificate_template_levels ("levelId", "certificateTemplateId");

CREATE INDEX IF NOT EXISTS certificate_template_levels_level_id
  ON certificate_template_levels ("levelId");

CREATE INDEX IF NOT EXISTS certificate_template_levels_template_id
  ON certificate_template_levels ("certificateTemplateId");
