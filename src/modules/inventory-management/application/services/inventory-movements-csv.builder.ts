import { escapeCsvValue } from "@shared/csv/csv.util";

/**
 * Pure CSV builder for the inventory movement-summary export: one row per
 * item matching the catalog filters, with ON_HAND stock-in / stock-out
 * movement counts and quantities for the requested date range.
 */
export interface InventoryMovementExportRow {
  name: string;
  sku: string;
  category: string | null;
  isActive: boolean;
  onHandQty: number;
  increaseCount: number;
  increaseQty: number;
  decreaseCount: number;
  decreaseQty: number;
}

const CSV_HEADERS = [
  "Item Name",
  "SKU",
  "Category",
  "Status",
  "On Hand (current)",
  "Increase Movements",
  "Increase Qty",
  "Decrease Movements",
  "Decrease Qty",
  "Net Qty Change",
] as const;

export function buildInventoryMovementsCsv(
  rows: InventoryMovementExportRow[],
): string {
  const lines = [CSV_HEADERS.map(escapeCsvValue).join(",")];
  for (const row of rows) {
    const cells = [
      row.name,
      row.sku,
      row.category ?? "Uncategorized",
      row.isActive ? "Active" : "Inactive",
      row.onHandQty,
      row.increaseCount,
      row.increaseQty,
      row.decreaseCount,
      // Stored signed; exported as a magnitude next to its own count column.
      Math.abs(row.decreaseQty),
      row.increaseQty + row.decreaseQty,
    ];
    lines.push(cells.map(escapeCsvValue).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}
