-- Migration: 20260625120200-purchase-orders-add-location-id
-- Destination warehouse for a purchase order. Defaults to 1 (central / MAIN_WH)
-- so existing and HQ POs stay central; a regional admin's restock PO targets
-- their own warehouse so the receipt credits the right location.

ALTER TABLE purchase_orders
  ADD COLUMN IF NOT EXISTS "locationId" INTEGER NOT NULL DEFAULT 1
  REFERENCES inventory_locations(id) ON UPDATE CASCADE;
