-- Migration: 20260625120000-admin-add-warehouse-location-id
-- Each regional (staff) admin owns one warehouse (an inventory_locations row),
-- entered when the super admin creates the admin. Nullable: super admins have
-- no dedicated warehouse and operate the central warehouse (location id 1).

ALTER TABLE admin
  ADD COLUMN IF NOT EXISTS "warehouseLocationId" INTEGER
  REFERENCES inventory_locations(id) ON UPDATE CASCADE;
