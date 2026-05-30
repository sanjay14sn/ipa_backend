-- Add human-readable code columns to franchise, students, and course_instructor,
-- and create the counters table for atomic roll-number allocation.

-- franchise: code + breakdown columns
ALTER TABLE franchise ADD COLUMN IF NOT EXISTS code VARCHAR UNIQUE;
ALTER TABLE franchise ADD COLUMN IF NOT EXISTS "stateCode" VARCHAR;
ALTER TABLE franchise ADD COLUMN IF NOT EXISTS "districtCode" VARCHAR;
ALTER TABLE franchise ADD COLUMN IF NOT EXISTS "districtRoll" INTEGER;
ALTER TABLE franchise ADD COLUMN IF NOT EXISTS "franchiseRoll" INTEGER;

-- students: code + breakdown columns
ALTER TABLE students ADD COLUMN IF NOT EXISTS code VARCHAR UNIQUE;
ALTER TABLE students ADD COLUMN IF NOT EXISTS "programCode" VARCHAR;
ALTER TABLE students ADD COLUMN IF NOT EXISTS "franchiseCode" VARCHAR;
ALTER TABLE students ADD COLUMN IF NOT EXISTS "rollSeq" INTEGER;

-- course_instructor: breakdown columns (instructorCode column already exists)
ALTER TABLE course_instructor ADD COLUMN IF NOT EXISTS "programCode" VARCHAR;
ALTER TABLE course_instructor ADD COLUMN IF NOT EXISTS "stateCode" VARCHAR;
ALTER TABLE course_instructor ADD COLUMN IF NOT EXISTS "rollSeq" INTEGER;

-- counters: atomic roll-number allocation
CREATE TABLE IF NOT EXISTS counters (
  scope  VARCHAR NOT NULL,
  key    VARCHAR NOT NULL,
  value  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (scope, key)
);
