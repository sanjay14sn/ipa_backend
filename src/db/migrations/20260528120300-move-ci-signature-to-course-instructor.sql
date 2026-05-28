-- Migration: 20260528120300-move-ci-signature-to-course-instructor
-- Course Instructor signature is now stored on the course_instructor row, not per-agreement.
-- Each CI uploads once; subsequent agreement signings are timestamp-only confirmations.

BEGIN;

ALTER TABLE course_instructor ADD COLUMN IF NOT EXISTS "ciSignature" VARCHAR(255) NULL;

UPDATE course_instructor ci
SET "ciSignature" = sub."ciSignature"
FROM (
  SELECT DISTINCT ON ("courseInstructorId") "courseInstructorId", "ciSignature"
  FROM ci_agreements
  WHERE "ciSignature" IS NOT NULL
  ORDER BY "courseInstructorId", id DESC
) sub
WHERE ci.id = sub."courseInstructorId";

ALTER TABLE ci_agreements ADD COLUMN IF NOT EXISTS "ciSigned" BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE ci_agreements
SET "ciSigned" = TRUE
WHERE "ciSignedAt" IS NOT NULL
   OR status IN ('PendingFranchiseeSignature', 'Signed', 'Expired', 'Void');

ALTER TABLE ci_agreements DROP COLUMN IF EXISTS "ciSignature";

COMMIT;
