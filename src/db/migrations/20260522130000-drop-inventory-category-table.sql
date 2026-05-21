-- Migration: 20260522130000-drop-inventory-category-table
-- Denormalizes the category relationship: replaces the integer FK
-- `categoryId` on both `inventory_items` and the legacy `inventory`
-- table with a plain VARCHAR `category` column, then drops the
-- `inventory_category` table.
--
-- Backfill copies `inventory_category.name` into the new column based
-- on the existing FK. Items with no category (categoryId IS NULL) get
-- category=NULL (nullable on inventory_items; the legacy `inventory`
-- column was NOT NULL but is only read by the dev bootstrap and any
-- still-NULL rows there would already be invalid pre-migration).
--
-- Categories going forward are governed by a hardcoded enum in the
-- application layer (src/shared-kernel/enums/inventory-category.enum.ts).
-- See README for the canonical list.

BEGIN;

-- 1) Add the new VARCHAR column on inventory_items (nullable, matches existing FK).
ALTER TABLE inventory_items
  ADD COLUMN IF NOT EXISTS category VARCHAR(255) NULL;

-- 2) Backfill inventory_items.category from inventory_category.name.
UPDATE inventory_items AS ii
SET category = ic.name
FROM inventory_category AS ic
WHERE ii."categoryId" = ic.id
  AND ii.category IS NULL;

-- 3) Drop the FK constraint on inventory_items.categoryId (autodiscovered name).
DO $$
DECLARE
  v_constraint TEXT;
BEGIN
  SELECT conname
    INTO v_constraint
    FROM pg_constraint
   WHERE conrelid = 'inventory_items'::regclass
     AND contype = 'f'
     AND conkey @> ARRAY[
       (SELECT attnum FROM pg_attribute
         WHERE attrelid = 'inventory_items'::regclass
           AND attname = 'categoryId')
     ];
  IF v_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE inventory_items DROP CONSTRAINT %I', v_constraint);
  END IF;
END $$;

-- 4) Drop the categoryId column on inventory_items.
ALTER TABLE inventory_items
  DROP COLUMN IF EXISTS "categoryId";

-- 5) Repeat for the legacy `inventory` source table.
ALTER TABLE inventory
  ADD COLUMN IF NOT EXISTS category VARCHAR(255) NULL;

UPDATE inventory AS i
SET category = ic.name
FROM inventory_category AS ic
WHERE i."categoryId" = ic.id
  AND i.category IS NULL;

DO $$
DECLARE
  v_constraint TEXT;
BEGIN
  SELECT conname
    INTO v_constraint
    FROM pg_constraint
   WHERE conrelid = 'inventory'::regclass
     AND contype = 'f'
     AND conkey @> ARRAY[
       (SELECT attnum FROM pg_attribute
         WHERE attrelid = 'inventory'::regclass
           AND attname = 'categoryId')
     ];
  IF v_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE inventory DROP CONSTRAINT %I', v_constraint);
  END IF;
END $$;

ALTER TABLE inventory
  DROP COLUMN IF EXISTS "categoryId";

-- 6) Drop the inventory_category table now that nothing references it.
DROP TABLE IF EXISTS inventory_category;

COMMIT;
