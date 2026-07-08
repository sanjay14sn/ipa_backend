-- Migration: 20260708120600-orders-add-allocation-location
-- F29: delivery decremented stock at hardcoded location 1 while allocation
-- reserved at the franchise's resolved warehouse — when they differed the
-- silent `if (balance)` skip left phantom on-hand stock at the real
-- warehouse. The allocation location is now persisted on the order when it
-- is resolved (mark-order-paid / immediate FREE-PAID publish) and re-used at
-- delivery. NULL for legacy rows — delivery falls back to location 1, the
-- historical behavior for everything allocated before this column existed.

BEGIN;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS "allocationLocationId" INTEGER NULL
    REFERENCES inventory_locations(id);

COMMIT;
