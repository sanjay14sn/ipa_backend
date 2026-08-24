ALTER TABLE practice_paper_mappings
  ADD COLUMN IF NOT EXISTS "levelMatchMode" VARCHAR(32) NOT NULL DEFAULT 'at_level';
