UPDATE practice_paper_mappings
SET "levelMatchMode" = 'completed_level'
WHERE "levelMatchMode" IS NULL OR "levelMatchMode" = 'at_level';

ALTER TABLE practice_paper_mappings
  ALTER COLUMN "levelMatchMode" SET DEFAULT 'completed_level';
