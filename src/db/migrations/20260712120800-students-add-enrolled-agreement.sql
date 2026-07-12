-- Migration: 20260712120800-students-add-enrolled-agreement
-- Partner-flow revamp step 6a: students record the agreement they were enrolled
-- under. Nullable at the schema level (NOT NULL is enforced by the application
-- for new enrollments; a hard NOT NULL migration follows once the prod orphan
-- count is confirmed 0 post-backfill).

BEGIN;

ALTER TABLE students ADD COLUMN IF NOT EXISTS "enrolledAgreementId" INTEGER;

ALTER TABLE students DROP CONSTRAINT IF EXISTS "students_enrolledAgreementId_fkey";
ALTER TABLE students
  ADD CONSTRAINT "students_enrolledAgreementId_fkey"
    FOREIGN KEY ("enrolledAgreementId") REFERENCES agreements(id)
    ON UPDATE CASCADE ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_students_enrolled_agreement
  ON students ("enrolledAgreementId");

COMMIT;
