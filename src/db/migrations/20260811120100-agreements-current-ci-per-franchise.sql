-- Migration: 20260811120100-agreements-current-ci-per-franchise
--
-- Multi-franchise CIs: a CI now holds one live agreement PER ATTACHED
-- FRANCHISE, not one globally. uq_agreements_current_ci (from
-- 20260712120200-agreements-status-recase-checks-indexes) guarded exactly one
-- live CI agreement per instructor; widen it to (courseInstructorId,
-- franchiseId) with the same live-status predicate.
--
-- Existing data satisfies the new index trivially (every CI has at most one
-- live agreement today). Ordering: after 20260811120000 by filename, though
-- there is no data dependency between the two.

BEGIN;

DROP INDEX IF EXISTS uq_agreements_current_ci;

CREATE UNIQUE INDEX IF NOT EXISTS uq_agreements_current_ci
  ON agreements ("courseInstructorId", "franchiseId")
  WHERE kind = 'CI' AND status IN ('APPROVED', 'ACTIVE', 'SUSPENDED');

COMMIT;
