-- Migration: 20260712120200-agreements-status-recase-checks-indexes
-- Partner-flow revamp step 4: agreements-only status re-valuation to UPPER_SNAKE
-- (Valid -> ACTIVE etc.), vocabulary CHECKs, and THE core invariant — partial
-- unique indexes guaranteeing one live agreement per (franchise, program) scope
-- and one live CI agreement per instructor. Other tables' status columns keep
-- their existing values (scope decision); they gain CHECKs elsewhere.

BEGIN;

-- 1. status re-valuation (agreements only)
UPDATE agreements SET status = CASE status
  WHEN 'Draft'      THEN 'DRAFT'
  WHEN 'Approved'   THEN 'APPROVED'
  WHEN 'Valid'      THEN 'ACTIVE'
  WHEN 'Suspended'  THEN 'SUSPENDED'
  WHEN 'Expired'    THEN 'EXPIRED'
  WHEN 'Void'       THEN 'VOID'
  WHEN 'Superseded' THEN 'SUPERSEDED'
  ELSE status END;

-- 2. vocabulary CHECKs
ALTER TABLE agreements DROP CONSTRAINT IF EXISTS chk_agreements_status;
ALTER TABLE agreements ADD CONSTRAINT chk_agreements_status
  CHECK (status IN ('DRAFT','APPROVED','ACTIVE','SUSPENDED','EXPIRED','VOID','SUPERSEDED'));

ALTER TABLE agreements DROP CONSTRAINT IF EXISTS chk_agreements_kind;
ALTER TABLE agreements ADD CONSTRAINT chk_agreements_kind
  CHECK (kind IN ('FRANCHISE','PROGRAM','CI'));

ALTER TABLE agreements DROP CONSTRAINT IF EXISTS chk_agreements_origin;
ALTER TABLE agreements ADD CONSTRAINT chk_agreements_origin
  CHECK (origin IN ('NEW','RENEWAL'));

-- PROGRAM and CI agreements are program-scoped; FRANCHISE rows may carry one too.
ALTER TABLE agreements DROP CONSTRAINT IF EXISTS chk_agreements_program_required;
ALTER TABLE agreements ADD CONSTRAINT chk_agreements_program_required
  CHECK (kind NOT IN ('PROGRAM','CI') OR "programId" IS NOT NULL);

-- courseInstructorId present exactly when kind = CI
ALTER TABLE agreements DROP CONSTRAINT IF EXISTS chk_agreements_ci_pointer;
ALTER TABLE agreements ADD CONSTRAINT chk_agreements_ci_pointer
  CHECK ((kind = 'CI') = ("courseInstructorId" IS NOT NULL));

-- superseded by chk_agreements_program_required
ALTER TABLE agreements DROP CONSTRAINT IF EXISTS chk_agreements_new_program_program_id;

-- 3. THE invariant: one live agreement per scope.
--    NOTE kind='CI' is deliberately excluded from the scope index — a franchise
--    holds a roster of CIs on the same program; CI uniqueness is per-instructor.
CREATE UNIQUE INDEX IF NOT EXISTS uq_agreements_current
  ON agreements ("franchiseId", COALESCE("programId", -1), kind)
  WHERE status IN ('APPROVED','ACTIVE','SUSPENDED') AND kind IN ('FRANCHISE','PROGRAM');

CREATE UNIQUE INDEX IF NOT EXISTS uq_agreements_current_ci
  ON agreements ("courseInstructorId")
  WHERE kind = 'CI' AND status IN ('APPROVED','ACTIVE','SUSPENDED');

-- 4. supporting indexes
CREATE INDEX IF NOT EXISTS idx_agreements_scope
  ON agreements ("franchiseId", "programId", kind, status);
CREATE INDEX IF NOT EXISTS idx_agreements_expiry
  ON agreements ("expiresAt")
  WHERE status IN ('ACTIVE','SUSPENDED','APPROVED') AND "expiresAt" IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_agreements_supersedes
  ON agreements ("supersedesId");
CREATE INDEX IF NOT EXISTS idx_agreements_instructor
  ON agreements ("courseInstructorId") WHERE kind = 'CI';

COMMIT;
