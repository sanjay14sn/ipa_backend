-- Migration: 20260526120000-receivable-items-add-gst-columns
-- Splits each receivable item's amount into principal + gst + payable so the
-- frontend can show the "principal + 18% GST = payable" breakdown directly,
-- and historical receipts stay auditable. GST treatment is inherited from
-- the parent agreement's `gstFranchiseFee` flag at plan-creation time.
--
-- - `gstFranchiseFee = TRUE`  → the franchise fee already contains GST →
--   gstAmount = 0, payableAmount = amount, isGstInclusive = TRUE.
-- - `gstFranchiseFee = FALSE` → the franchise fee is net → gstAmount =
--   round(amount * 0.18, 2), payableAmount = round(amount * 1.18, 2),
--   isGstInclusive = FALSE.
-- - `gstFranchiseFee = NULL`  → treated as FALSE/exclusive to mirror the
--   runtime helper `applyGstToFranchiseFee` (which only treats `=== true`
--   as inclusive). Conservative default — adds GST.
--
-- The legacy `amount` column stays in place; it mirrors `principalAmount`
-- for one release before being dropped in a follow-up migration.

ALTER TABLE receivable_items
  ADD COLUMN IF NOT EXISTS "principalAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "gstAmount"       DECIMAL(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "payableAmount"   DECIMAL(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "isGstInclusive"  BOOLEAN       NOT NULL DEFAULT TRUE;

-- Backfill: walk receivable_items → receivable_plans → agreements to get
-- the GST treatment flag for each plan, then derive the four new columns.
WITH plan_gst AS (
  SELECT
    rp.id                                AS plan_id,
    COALESCE(a."gstFranchiseFee", FALSE) AS is_inclusive
  FROM receivable_plans rp
  JOIN agreements a ON a.id = rp."agreementId"
)
UPDATE receivable_items ri
SET
  "principalAmount" = ri.amount,
  "gstAmount"       = CASE WHEN pg.is_inclusive THEN 0
                           ELSE ROUND(ri.amount * 0.18, 2) END,
  "payableAmount"   = CASE WHEN pg.is_inclusive THEN ri.amount
                           ELSE ROUND(ri.amount * 1.18, 2) END,
  "isGstInclusive"  = pg.is_inclusive
FROM plan_gst pg
WHERE pg.plan_id = ri."planId";
