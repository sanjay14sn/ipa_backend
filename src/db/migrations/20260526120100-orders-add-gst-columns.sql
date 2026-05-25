-- Migration: 20260526120100-orders-add-gst-columns
-- Splits each order's totalAmount into subtotal + gst + total so the order
-- invoice UI can render a clean "Subtotal + GST = Total" breakdown instead
-- of a single opaque total. New orders created after this migration carry
-- accurate values; legacy rows are backfilled with subtotalAmount = totalAmount
-- and gstAmount = 0 (UI degrades gracefully to "Total only" for those).

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS "subtotalAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "gstAmount"      DECIMAL(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "isGstInclusive" BOOLEAN       NOT NULL DEFAULT TRUE;

-- Backfill: legacy rows have a single totalAmount with GST already baked in
-- (or not — we cannot retroactively distinguish), so mirror it as subtotal
-- and set gstAmount to 0. isGstInclusive = TRUE prevents the UI from showing
-- a misleading 18% breakdown on these rows.
UPDATE orders
SET "subtotalAmount" = "totalAmount",
    "gstAmount"      = 0,
    "isGstInclusive" = TRUE
WHERE "subtotalAmount" = 0
  AND "totalAmount" > 0;
