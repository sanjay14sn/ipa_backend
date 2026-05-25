-- Migration: 20260526120300-franchisee-payments-split-tax
-- The existing `tax` column has been doubling for two different things:
--   1. Razorpay's payment-processing fee tax (what Razorpay charges *us* on the
--      gateway fee — comes straight from the payment-captured webhook).
--   2. Implicit goods/services GST on what the franchisee is paying us.
-- Surfacing them in one column as "GST / Tax" misled the UI and made audits
-- ambiguous. This migration adds two explicit columns so downstream code can
-- bind to the right value, and backfills the existing tax history into
-- `gatewayFeeTaxAmount`. The legacy `tax` column stays in place for one
-- release as a fallback for any reader we haven't updated yet.

ALTER TABLE franchisee_payments
  ADD COLUMN IF NOT EXISTS "gatewayFeeTaxAmount" DECIMAL(10,2),
  ADD COLUMN IF NOT EXISTS "goodsGstAmount"      DECIMAL(10,2);

-- Backfill: the historical `tax` field came from Razorpay's webhook (paise →
-- rupees), so it represents the gateway-fee tax. Copy it forward.
UPDATE franchisee_payments
SET "gatewayFeeTaxAmount" = "tax"
WHERE "gatewayFeeTaxAmount" IS NULL
  AND "tax" IS NOT NULL;

-- Backfill `goodsGstAmount` from the linked receivable_item (the only place
-- we have authoritative goods-GST history). Order-linked payments cannot be
-- retroactively backfilled because legacy orders did not split their GST.
UPDATE franchisee_payments fp
SET "goodsGstAmount" = ri."gstAmount"
FROM receivable_items ri
WHERE fp."receivableItemId" = ri.id
  AND fp."goodsGstAmount" IS NULL
  AND ri."gstAmount" > 0;
