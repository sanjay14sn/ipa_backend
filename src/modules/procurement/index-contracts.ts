/**
 * The procurement context's cross-module port surface.
 *
 * IMPORT-FREE apart from shared-kernel by rule (`index-contracts-is-leaf`,
 * severity error) — that is what lets ProcurementReadModule declare
 * `imports: []` and be importable from any direction without forming a cycle.
 *
 * One READ lives here: resolving purchase-receipt ids to their human-facing
 * reference (PO reference + supplier name), which inventory-management needs
 * to label stock-movement ledger rows without importing this module's
 * internals.
 */

export const RECEIPT_DISPLAY_READER = Symbol("RECEIPT_DISPLAY_READER");

export interface ReceiptDisplayRef {
  receiptId: number;
  purchaseOrderId: number;
  /** The PO's referenceNo when set, else null — display falls back to ids. */
  poReferenceNo: string | null;
  supplierName: string | null;
}

export interface ReceiptDisplayReader {
  /** Batch lookup; unknown ids are simply absent from the result. */
  getReceiptDisplayRefs(receiptIds: number[]): Promise<ReceiptDisplayRef[]>;
}
