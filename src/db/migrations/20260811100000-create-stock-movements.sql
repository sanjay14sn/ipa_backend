-- Immutable per-item stock movement ledger (docs/inventory-movement-history/).
-- One row per business movement: order allocation/backorder (ON_ORDER +),
-- cancel release (ON_ORDER -), receipt (ON_HAND +), delivery (ON_HAND -),
-- manual adjustment (ON_HAND +/-). `onHandAfter` is the post-movement on-hand
-- balance; NULL for ON_ORDER rows and for backfilled history where the
-- running balance cannot be reconstructed exactly.
-- Reference ids are cross-context and deliberately un-FK'd (referenced by id
-- only); item and location FKs match stock_adjustments.
CREATE TABLE IF NOT EXISTS stock_movements (
  id                    SERIAL PRIMARY KEY,
  "inventoryItemId"     INT           NOT NULL REFERENCES inventory_items(id),
  "locationId"          INT           NOT NULL REFERENCES inventory_locations(id),
  "movementType"        VARCHAR(40)   NOT NULL,
  bucket                VARCHAR(10)   NOT NULL,
  "deltaQty"            INT           NOT NULL,
  "onHandAfter"         INT               NULL,
  "orderId"             INT               NULL,
  "shipmentId"          INT               NULL,
  "purchaseReceiptId"   INT               NULL,
  "stockAdjustmentId"   INT               NULL,
  "actorAdminId"        INT               NULL,
  note                  VARCHAR(500)      NULL,
  backfilled            BOOLEAN       NOT NULL DEFAULT FALSE,
  "occurredAt"          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  "createdAt"           TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  "updatedAt"           TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_stock_movements_delta_nonzero CHECK ("deltaQty" <> 0),
  CONSTRAINT chk_stock_movements_bucket CHECK (bucket IN ('ON_HAND', 'ON_ORDER'))
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_item_occurred
  ON stock_movements ("inventoryItemId", "occurredAt" DESC);

-- Heal drift: the prod stock_adjustments table was created by sequelize sync,
-- which skipped the index the 20260523120000 migration specified.
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_item_created
  ON stock_adjustments ("inventoryItemId", "createdAt" DESC);
