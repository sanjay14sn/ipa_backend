-- Migration: 20260523120000-create-stock-adjustments
-- Creates the `stock_adjustments` audit table for manual inventory stock
-- adjustments made by administrators. Each row captures a single
-- positive or negative quantity change against an inventory balance,
-- with a required reason and the admin who performed it.
--
-- Positive adjustments trigger backorder fulfillment in order-management
-- (same FIFO logic that runs after a PO receipt). Negative adjustments
-- reduce stock and never affect backorders. The aggregate enforces that
-- `onHandQty + deltaQty >= 0`.

CREATE TABLE IF NOT EXISTS stock_adjustments (
  id                  SERIAL PRIMARY KEY,
  "inventoryItemId"   INT          NOT NULL REFERENCES inventory_items(id),
  "locationId"        INT          NOT NULL REFERENCES inventory_locations(id),
  "deltaQty"          INT          NOT NULL,
  reason              VARCHAR(500) NOT NULL,
  "unitCost"          DECIMAL(10,2)         NULL,
  "adjustedBy"        INT          NOT NULL,
  "createdAt"         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  "updatedAt"         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_stock_adjustments_delta_nonzero CHECK ("deltaQty" <> 0)
);

CREATE INDEX IF NOT EXISTS idx_stock_adjustments_item_created
  ON stock_adjustments ("inventoryItemId", "createdAt" DESC);
