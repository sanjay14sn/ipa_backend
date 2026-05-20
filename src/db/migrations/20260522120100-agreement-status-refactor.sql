-- Migration: 20260522120100-agreement-status-refactor
-- Refactor `agreements.status` to the new lifecycle model where the agreement
-- IS the single source of truth for program scope state.
--
-- Old values:  Draft | PendingSignature | Signed | Void | Expired
-- New values:  Draft | Approved          | Valid  | Suspended | Void
--
-- Mapping:
--   Draft            → Draft       (unchanged, reserved for admin work-in-progress)
--   PendingSignature → Approved    (admin approved, awaiting franchisee signature + payment)
--   Signed           → Valid       (signed + payment linked is the new "in force" state)
--   Expired          → Void        (collapse — expired is irrecoverable, treat as void)
--   Void             → Void        (unchanged)
--
-- Note: CI agreements (`ci_agreements` table) keep their own enum
-- (`CIAgreementStatus`) and are NOT touched by this migration. The `agreements`
-- table holds NEW_FRANCHISE / NEW_PROGRAM / RENEWAL / CI_AGREEMENT rows; the
-- CI_AGREEMENT rows in this table follow the franchise lifecycle (they were
-- created with PendingSignature → Signed before this refactor), so they get
-- the same remap.

UPDATE agreements SET status = 'Approved'  WHERE status = 'PendingSignature';
UPDATE agreements SET status = 'Valid'     WHERE status = 'Signed';
UPDATE agreements SET status = 'Void'      WHERE status = 'Expired';

-- Down direction is partially reversible:
--   Valid    → Signed
--   Approved → PendingSignature
-- but `Expired` data is lost (was collapsed into Void). Roll back only on
-- staging from a fresh restore.
