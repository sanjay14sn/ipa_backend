-- Migration: 20260603120000-derive-operational-status-slim-review-fields
-- Slim the franchise and course_instructor status columns down to
-- application/onboarding REVIEW states. Operational standing is no longer
-- stored on these rows — it is derived from agreements:
--   * franchise  -> count of Valid agreements ("N valid agreements")
--   * course_instructor -> latest CI agreement status (valid/expired/void)
--
-- The TS enums were narrowed in the same change:
--   FranchiseStatus -> Pending | Approved | Rejected
--   CiStatus        -> Pending | Approved | Rejected | Payment | Training
--
-- This remaps any rows still holding a removed operational value onto a valid
-- review value BEFORE the narrowed enum is consulted at runtime. The columns
-- stay STRING NOT NULL; only the set of values they hold changes.
--
--   franchise.status:         Active | Suspended | Inactive -> Approved
--   course_instructor.status: Active -> Training, Inactive -> Rejected
--
-- `course_instructor.isActive` (the login/credential gate) is intentionally
-- NOT touched. Idempotent: re-running matches nothing once remapped.

BEGIN;

-- Previously-operational franchises were, by definition, already approved; the
-- operational truth now lives in their agreements (Valid agreement count).
UPDATE franchise
SET status = 'Approved'
WHERE status IN ('Active', 'Suspended', 'Inactive');

-- An Active CI had completed onboarding; 'Training' is the closest retained
-- workflow state (still credential-eligible). Inactive CIs map to 'Rejected'.
UPDATE course_instructor
SET status = 'Training'
WHERE status = 'Active';

UPDATE course_instructor
SET status = 'Rejected'
WHERE status = 'Inactive';

-- Guard: abort if any removed operational value somehow survived the remap,
-- rather than leaving rows that violate the narrowed runtime enums.
DO $$
DECLARE
  leftover BIGINT;
BEGIN
  SELECT
    (SELECT COUNT(*) FROM franchise         WHERE status IN ('Active', 'Suspended', 'Inactive'))
  + (SELECT COUNT(*) FROM course_instructor WHERE status IN ('Active', 'Inactive'))
  INTO leftover;

  IF leftover > 0 THEN
    RAISE EXCEPTION
      'Operational-status remap incomplete: % row(s) still hold a removed value', leftover;
  END IF;

  RAISE NOTICE 'Operational-status remap complete: franchise & course_instructor hold review states only';
END $$;

COMMIT;
