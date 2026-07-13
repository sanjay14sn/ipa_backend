-- Migration: 20260712121000-program-requests-drop-vestigial
-- Partner-flow revamp step 7 rider: program_requests.activatedAt/cancelledAt are
-- legacy audit columns from the pre-agreement-centric request lifecycle (cancel
-- records as Rejected + rejectionReason; activation truth is the agreement's
-- status). The code stops reading/writing them in this release.

BEGIN;

ALTER TABLE program_requests
  DROP COLUMN IF EXISTS "activatedAt",
  DROP COLUMN IF EXISTS "cancelledAt";

COMMIT;
