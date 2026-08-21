-- Migration: 20260821100000-inventory-items-history-constraint-repair
-- Deleting an inventory item must never cascade away transactional history
-- (same policy as the 20260712 agreements constraint repair): order lines,
-- stock adjustments and procurement lines are financial/audit records. Flip
-- their inventory_items FKs from CASCADE to RESTRICT so deleting a traded
-- item is blocked by the DB (the app maps the violation to a friendly 409).
-- Config-style references (level/training-level template assignments, kits,
-- balances, supplier terms, reservations) keep CASCADE — the delete flow
-- clears them deliberately. stock_movements already blocks (NO ACTION).

BEGIN;

ALTER TABLE order_items DROP CONSTRAINT IF EXISTS "order_items_inventoryItemId_fkey";
ALTER TABLE order_items
  ADD CONSTRAINT "order_items_inventoryItemId_fkey"
    FOREIGN KEY ("inventoryItemId") REFERENCES inventory_items(id)
    ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE stock_adjustments DROP CONSTRAINT IF EXISTS "stock_adjustments_inventoryItemId_fkey";
ALTER TABLE stock_adjustments
  ADD CONSTRAINT "stock_adjustments_inventoryItemId_fkey"
    FOREIGN KEY ("inventoryItemId") REFERENCES inventory_items(id)
    ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE purchase_order_lines DROP CONSTRAINT IF EXISTS "purchase_order_lines_inventoryItemId_fkey";
ALTER TABLE purchase_order_lines
  ADD CONSTRAINT "purchase_order_lines_inventoryItemId_fkey"
    FOREIGN KEY ("inventoryItemId") REFERENCES inventory_items(id)
    ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE purchase_receipt_lines DROP CONSTRAINT IF EXISTS "purchase_receipt_lines_inventoryItemId_fkey";
ALTER TABLE purchase_receipt_lines
  ADD CONSTRAINT "purchase_receipt_lines_inventoryItemId_fkey"
    FOREIGN KEY ("inventoryItemId") REFERENCES inventory_items(id)
    ON UPDATE CASCADE ON DELETE RESTRICT;

COMMIT;
