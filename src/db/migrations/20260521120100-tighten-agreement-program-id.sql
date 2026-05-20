-- Migration: 20260521120100-tighten-agreement-program-id
-- A NEW_PROGRAM agreement must always reference the program it covers.
-- The domain entity already enforces this at write time; this CHECK makes
-- the rule durable at the storage layer so it cannot drift via direct SQL.

ALTER TABLE agreements
  ADD CONSTRAINT chk_agreements_new_program_program_id
  CHECK (type <> 'NEW_PROGRAM' OR "programId" IS NOT NULL)
  NOT VALID;

-- Validate against existing rows in a separate step so the lock window stays small.
ALTER TABLE agreements
  VALIDATE CONSTRAINT chk_agreements_new_program_program_id;
