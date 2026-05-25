-- Migration: 20260527120000-franchisee-payments-backfill-order-goods-gst
-- Follow-up to 20260526120300-franchisee-payments-split-tax.sql.
--
-- The earlier migration backfilled `goodsGstAmount` for receivable-item
-- payments (franchise fee / EMI), but not for order payments. ORDER_PAYMENT
-- rows created after migration `20260526120100-orders-add-gst-columns.sql`
-- have a linked `orders.gstAmount`, but their payment row still shows
-- `goodsGstAmount = NULL` because the generic `/billing/payment/initiate`
-- endpoint did not forward the GST portion until commit-`<pending>`.
--
-- Backfill: copy the order's `gstAmount` onto the payment row when both
-- exist. Legacy orders that pre-date the orders-GST split migration have
-- `gstAmount = 0`, so they don't qualify and stay NULL (acceptable).

UPDATE franchisee_payments fp
SET "goodsGstAmount" = o."gstAmount"
FROM orders o
WHERE fp."orderId" = o.id
  AND fp.type = 'ORDER_PAYMENT'
  AND fp."goodsGstAmount" IS NULL
  AND o."gstAmount" > 0;
