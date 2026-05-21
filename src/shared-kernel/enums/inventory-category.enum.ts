/**
 * Canonical list of inventory item categories.
 *
 * Categories are stored as plain strings on `inventory_items.category` and the
 * legacy `inventory.category` columns. The set is closed: writes must use
 * one of these values. Reads from older databases that contain different
 * strings will round-trip as `unknown` for display purposes.
 */
export enum InventoryCategory {
  Books = 'Books',
  TShirts = 'T-Shirts',
  BagsAndKits = 'Bags & Kits',
  Equipment = 'Equipment',
  Stationery = 'Stationery',
  FlashCards = 'Flash Cards',
  PerformanceCards = 'Performance Cards',
  QuestionPapers = 'Question Papers',
  FormsAndDocuments = 'Forms & Documents',
}

export const INVENTORY_CATEGORIES: ReadonlyArray<InventoryCategory> =
  Object.values(InventoryCategory);

export function isInventoryCategory(value: unknown): value is InventoryCategory {
  return (
    typeof value === 'string' &&
    INVENTORY_CATEGORIES.includes(value as InventoryCategory)
  );
}
