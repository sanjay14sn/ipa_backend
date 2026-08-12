import { escapeCsvValue } from "@shared/csv/csv.util";

/**
 * Pure CSV builder for the inventory movement-summary export: one row per
 * item matching the catalog filters, with quantity totals for EVERY movement
 * type the ledger records. Single-direction types get one column labelled
 * with their direction; MANUAL_ADJUSTMENT is the only bidirectional type and
 * gets an increase column and a decrease column.
 */
export interface InventoryMovementExportRow {
  name: string;
  sku: string;
  category: string | null;
  isActive: boolean;
  onHandQty: number;
  /** SUPPLIER_RECEIVED — stock increase only. */
  receivedQty: number;
  /** ORDER_FULFILL — stock decrease only (magnitude). */
  dispatchedQty: number;
  /** MANUAL_ADJUSTMENT, positive deltas. */
  adjustedIncreaseQty: number;
  /** MANUAL_ADJUSTMENT, negative deltas (magnitude). */
  adjustedDecreaseQty: number;
  /** ORDER_RESERVE — on-order increase only. */
  allocatedQty: number;
  /** ORDER_BACKORDER — on-order increase only. */
  backorderedQty: number;
  /** ORDER_CANCEL_RELEASE — on-order decrease only (magnitude). */
  releasedQty: number;
}

const CSV_HEADERS = [
  "Item Name",
  "SKU",
  "Category",
  "Status",
  "On Hand (current)",
  "Received (Stock Increase)",
  "Dispatched (Stock Decrease)",
  "Adjusted - Increase",
  "Adjusted - Decrease",
  "Allocated (On-order Increase)",
  "Backordered (On-order Increase)",
  "Released (On-order Decrease)",
  "Total Stock Increase",
  "Total Stock Decrease",
  "Net Stock Change",
] as const;

export function buildInventoryMovementsCsv(
  rows: InventoryMovementExportRow[],
): string {
  const lines = [CSV_HEADERS.map(escapeCsvValue).join(",")];
  for (const row of rows) {
    const totalIncrease = row.receivedQty + row.adjustedIncreaseQty;
    const totalDecrease = row.dispatchedQty + row.adjustedDecreaseQty;
    const cells = [
      row.name,
      row.sku,
      row.category ?? "Uncategorized",
      row.isActive ? "Active" : "Inactive",
      row.onHandQty,
      row.receivedQty,
      row.dispatchedQty,
      row.adjustedIncreaseQty,
      row.adjustedDecreaseQty,
      row.allocatedQty,
      row.backorderedQty,
      row.releasedQty,
      totalIncrease,
      totalDecrease,
      totalIncrease - totalDecrease,
    ];
    lines.push(cells.map(escapeCsvValue).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}
