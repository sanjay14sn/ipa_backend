-- Migration: 20260521120200-collapse-program-request-statuses
-- Align program_requests lifecycle with the franchise lifecycle:
--   Requested → Approved → Active   (was: Requested → TermsSet → PendingSignature → Active).
--
-- TermsSet and PendingSignature collapse into a single Approved state. The
-- request now flips to Active only after PAYMENT_VERIFIED for the linked
-- NEW_PROGRAM agreement (mirrors franchise activation). Signing alone no
-- longer activates a program request.

UPDATE program_requests
   SET status = 'Approved'
 WHERE status IN ('TermsSet', 'PendingSignature');

-- Recreate the unique "live request per (franchise, program)" index with the
-- new status values. Dropping first keeps the operation idempotent on reruns.
DROP INDEX IF EXISTS uq_program_requests_active;

CREATE UNIQUE INDEX uq_program_requests_active
  ON program_requests ("franchiseId", "programId")
  WHERE status IN ('Requested', 'Approved', 'Active');
