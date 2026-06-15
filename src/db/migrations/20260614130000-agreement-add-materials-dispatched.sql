-- Migration: 20260614130000-agreement-add-materials-dispatched
-- Adds the `materialsDispatched` boolean tag (+ `materialsDispatchedAt`) to
-- `agreements`. This mirrors the students'/CIs' `materialsOrdered` tag for the
-- franchise: it marks whether the one-time franchise kit has been dispatched.
--
-- Workflow:
--   - New franchises start `materialsDispatched=false`. Only the admin can do
--     the first (free) franchise-kit dispatch, which flips this to true (set
--     atomically alongside `franchiseKitOrderId` in claimFranchiseKitDispatch).
--   - Once true, the franchisee may re-order franchise-kit items themselves.
--   - Admin "setup existing franchise" can set it directly (default true) with
--     no kit order generated.
--
-- Backfill rule: every existing NEW_FRANCHISE agreement is treated as already
-- dispatched so currently-operational franchises are never locked out of the
-- franchise-kit re-order flow.

ALTER TABLE agreements
  ADD COLUMN IF NOT EXISTS "materialsDispatched"   BOOLEAN     NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "materialsDispatchedAt" TIMESTAMPTZ NULL;

UPDATE agreements
   SET "materialsDispatched" = TRUE
 WHERE type = 'NEW_FRANCHISE';
