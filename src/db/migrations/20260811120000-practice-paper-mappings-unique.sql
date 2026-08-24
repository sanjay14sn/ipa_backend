-- Up Migration
-- One practice paper assignment per (paper, stream, level) combination.
CREATE UNIQUE INDEX IF NOT EXISTS practice_paper_mappings_paper_stream_level_uidx
  ON practice_paper_mappings (paper, stream, level);

-- Down Migration
/*
DROP INDEX IF EXISTS practice_paper_mappings_paper_stream_level_uidx;
*/
