BEGIN;

ALTER TABLE student_competition_registrations 
ADD COLUMN "isPaidToFranchise" BOOLEAN NOT NULL DEFAULT FALSE;

COMMIT;
