-- Migration: merge course_instructor_identity into course_instructor
-- Sequelize 7 with Postgres quotes camelCase attribute names, so new columns
-- match the attribute names declared in the TypeScript model exactly.

-- 1. Add auth columns (nullable — NULL means credentials not yet issued)
ALTER TABLE course_instructor
  ADD COLUMN IF NOT EXISTS "password"            VARCHAR,
  ADD COLUMN IF NOT EXISTS "refreshToken"        VARCHAR,
  ADD COLUMN IF NOT EXISTS "isActive"            BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "credentialsIssuedAt" TIMESTAMPTZ;

-- 2. Copy existing credentials into the CI row
UPDATE course_instructor ci
SET
  "password"            = cii."password",
  "refreshToken"        = cii."refreshToken",
  "isActive"            = cii."isActive",
  "credentialsIssuedAt" = cii."credentialsIssuedAt"
FROM course_instructor_identity cii
WHERE cii."instructorId" = ci.id;

-- 3. Unique constraint on email for auth lookups.
--    PostgreSQL UNIQUE allows multiple NULLs, so unapproved CIs (no email) are fine.
ALTER TABLE course_instructor
  ADD CONSTRAINT course_instructor_email_unique UNIQUE (email);

-- 4. Drop the now-redundant identity table
DROP TABLE IF EXISTS course_instructor_identity;
