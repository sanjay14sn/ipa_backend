-- Migration: 20260522120200-program-request-status-collapse-v2
-- Collapse `program_requests.status` to the 3-value historical record.
--
-- Old values:  Requested | Approved | Active   | Rejected | Cancelled
-- New values:  Pending   | Approved | Rejected
--
-- Rationale: with the agreement-status refactor, the agreement is the SOLE
-- determiner of UI state. `program_requests` is now only a historical audit:
-- who asked for what, when, and what the admin decided. There is no "Active"
-- meaning at the request level anymore (Valid agreement is the new "active").
--
-- Mapping:
--   Requested → Pending    (rename — request submitted, awaiting admin)
--   Approved  → Approved   (unchanged — admin approved & spawned an agreement)
--   Active    → Approved   (collapse — active was just "approved AND signed/paid",
--                           which is now derivable from the agreement)
--   Rejected  → Rejected   (unchanged)
--   Cancelled → Rejected   (collapse — both are terminal "didn't happen")

UPDATE program_requests SET status = 'Pending'  WHERE status = 'Requested';
UPDATE program_requests SET status = 'Approved' WHERE status = 'Active';
UPDATE program_requests SET status = 'Rejected' WHERE status = 'Cancelled';

-- Recreate the live-request uniqueness index using the new status names.
DROP INDEX IF EXISTS uq_program_requests_active;

CREATE UNIQUE INDEX uq_program_requests_active
  ON program_requests ("franchiseId", "programId")
  WHERE status IN ('Pending', 'Approved');

-- Down: irreversible. The collapse loses information (Active/Cancelled).
