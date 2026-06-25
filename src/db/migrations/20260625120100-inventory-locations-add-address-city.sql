-- Migration: 20260625120100-inventory-locations-add-address-city
-- Warehouse address details captured when a regional admin (and their
-- warehouse) is created by the super admin.

ALTER TABLE inventory_locations
  ADD COLUMN IF NOT EXISTS "address" VARCHAR(255);

ALTER TABLE inventory_locations
  ADD COLUMN IF NOT EXISTS "city" VARCHAR(255);
