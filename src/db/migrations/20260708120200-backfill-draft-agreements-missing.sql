-- Migration: 20260708120200-backfill-draft-agreements-missing
-- Backfill draft agreements for pending franchises that have no NEW_FRANCHISE
-- agreement row at all.
--
-- Between 2026-06-02 and this migration, public applications
-- (FranchiseOnboardingService.submitPublicApplication) created the draft
-- agreement in an async FRANCHISE_APPLICATION_SUBMITTED listener that logged
-- and swallowed failures — a draft-creation hiccup left the franchise Pending
-- with no agreement row, unable to be approved and (once the operational
-- guard defaults to deny) locked out. Draft creation now happens inline in
-- the submit transaction; this covers the rows the listener missed.
--
-- This creates ONE Draft NEW_FRANCHISE agreement per *pending* franchise that
-- has no NEW_FRANCHISE agreement row of any status, defaulting the program to
-- id 1 (the original selection was only carried on the event and is not
-- recoverable). Financial terms are left NULL on purpose — the admin fills
-- them via /admin/franchise/:id/set-terms before approving, exactly like the
-- normal onboarding flow. The title mirrors the live code path
-- (`Franchise Agreement <franchiseId>`).
--
-- Idempotent: a franchise that already has any NEW_FRANCHISE agreement is
-- skipped, so re-running creates nothing further.

BEGIN;

-- Guard: program id 1 must exist, otherwise every backfilled agreement would
-- reference a non-existent program. Fail loudly rather than write bad data.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM program WHERE id = 1) THEN
    RAISE EXCEPTION
      'Program id 1 does not exist - cannot backfill draft agreements for pending franchises';
  END IF;
END $$;

INSERT INTO agreements (
  type,
  status,
  signed,
  "franchiseId",
  "franchiseeId",
  "programId",
  title,
  "createdAt",
  "updatedAt"
)
SELECT
  'NEW_FRANCHISE'                AS type,
  'Draft'                        AS status,
  FALSE                          AS signed,
  f.id                           AS "franchiseId",
  f."franchiseeId"               AS "franchiseeId",
  1                              AS "programId",
  'Franchise Agreement ' || f.id AS title,
  NOW()                          AS "createdAt",
  NOW()                          AS "updatedAt"
FROM franchise f
WHERE f.status = 'Pending'
  AND f."franchiseeId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM agreements a
    WHERE a."franchiseId" = f.id
      AND a.type = 'NEW_FRANCHISE'
  );

-- Verify the backfill actually covered every eligible pending franchise. If the
-- INSERT silently matched nothing (e.g. a predicate/column-name mistake), this
-- count stays > 0 and aborts the migration instead of leaving franchises stuck.
DO $$
DECLARE
  still_missing BIGINT;
BEGIN
  SELECT COUNT(*) INTO still_missing
  FROM franchise f
  WHERE f.status = 'Pending'
    AND f."franchiseeId" IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM agreements a
      WHERE a."franchiseId" = f.id
        AND a.type = 'NEW_FRANCHISE'
    );

  IF still_missing > 0 THEN
    RAISE EXCEPTION
      'Backfill incomplete: % pending franchise(s) still have no NEW_FRANCHISE agreement', still_missing;
  END IF;

  RAISE NOTICE 'Backfill complete: every eligible pending franchise now has a NEW_FRANCHISE agreement';
END $$;

COMMIT;
