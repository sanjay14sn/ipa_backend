-- Migration: 20260602120000-backfill-draft-agreements-pending-franchises
-- Backfill draft agreements for legacy pending franchises that have none.
--
-- Franchises created through the public enquiry form
-- (FranchiseOnboardingService.submitPublicApplication) historically did not get
-- a draft agreement: the selected program was only carried on the
-- FRANCHISE_APPLICATION_SUBMITTED event and never persisted. Without a Draft
-- NEW_FRANCHISE agreement the admin approval flow (FranchiseNetworkService
-- .approveFranchise) cannot resolve the requested program or attach payroll
-- terms, so those applications are stuck "Pending" and cannot be approved.
--
-- This creates ONE Draft NEW_FRANCHISE agreement per *pending* franchise that
-- does not already have one, defaulting the program to id 1 (the original
-- selection was not stored anywhere recoverable). Financial terms are left NULL
-- on purpose — the admin fills them via /admin/franchise/:id/set-terms before
-- approving, exactly like the normal onboarding flow. The title mirrors the
-- live code path (`Franchise Agreement <franchiseId>`).
--
-- Idempotent: a franchise that already has a NEW_FRANCHISE Draft is skipped, so
-- re-running creates nothing further. This also means franchises that already
-- got a draft (authenticated apply path, or the new application listener) are
-- left untouched.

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
      AND a.status = 'Draft'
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
        AND a.status = 'Draft'
    );

  IF still_missing > 0 THEN
    RAISE EXCEPTION
      'Backfill incomplete: % pending franchise(s) still have no draft agreement', still_missing;
  END IF;

  RAISE NOTICE 'Backfill complete: every eligible pending franchise now has a NEW_FRANCHISE draft agreement';
END $$;

COMMIT;
