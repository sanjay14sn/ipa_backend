-- Migration: 20260613120000-franchise-kit-tables
-- Franchise Kit feature:
--   - franchise_kit_item: per-program template of kit items every new franchise
--     receives (admin-managed, scoped to a program).
--   - franchise_kit_selection: per-franchise customization seeded from the
--     template; quantity and optional unit-price override per franchise.
--     "unitPriceOverride" NULL means inherit inventory_items."unitPrice".
--   - agreements."franchiseKitOrderId": set when the one-time free franchise
--     kit order is dispatched for a NEW_FRANCHISE agreement (idempotency
--     marker + deep link to the created order).

CREATE TABLE IF NOT EXISTS franchise_kit_item (
  id                SERIAL PRIMARY KEY,
  "programId"       INTEGER NOT NULL REFERENCES programs(id)
                    ON DELETE CASCADE ON UPDATE CASCADE,
  "inventoryItemId" INTEGER NOT NULL REFERENCES inventory_items(id)
                    ON DELETE CASCADE ON UPDATE CASCADE,
  "defaultQuantity" INTEGER NOT NULL DEFAULT 1,
  "isActive"        BOOLEAN NOT NULL DEFAULT TRUE,
  "createdAt"       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS franchise_kit_item_program_inventory_unique
  ON franchise_kit_item ("programId", "inventoryItemId");

CREATE TABLE IF NOT EXISTS franchise_kit_selection (
  id                    SERIAL PRIMARY KEY,
  "franchiseId"         VARCHAR NOT NULL REFERENCES franchise(id),
  "franchiseKitItemId"  INTEGER NOT NULL REFERENCES franchise_kit_item(id)
                        ON DELETE CASCADE ON UPDATE CASCADE,
  quantity              INTEGER NOT NULL DEFAULT 1,
  "unitPriceOverride"   DECIMAL(10,2),
  "createdAt"           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS franchise_kit_selection_franchise_id_kit_item_id_unique
  ON franchise_kit_selection ("franchiseId", "franchiseKitItemId");

CREATE INDEX IF NOT EXISTS franchise_kit_selection_franchise_id
  ON franchise_kit_selection ("franchiseId");

CREATE INDEX IF NOT EXISTS franchise_kit_selection_franchise_kit_item_id
  ON franchise_kit_selection ("franchiseKitItemId");

ALTER TABLE agreements
  ADD COLUMN IF NOT EXISTS "franchiseKitOrderId" INTEGER;
