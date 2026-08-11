/**
 * The inventory-management context's cross-module port surface.
 *
 * IMPORT-FREE apart from shared-kernel by rule (`index-contracts-is-leaf`,
 * severity error) — that is what lets InventoryManagementReadModule declare
 * `imports: []` and be importable from any direction without forming a cycle.
 *
 * This file exists for the one WRITE another context performs on the stock
 * movement ledger: fulfillment records ORDER_FULFILL rows when a shipment is
 * delivered, inside its own delivery transaction. Everything else that writes
 * the ledger lives inside inventory-management and uses the repository
 * directly.
 */

import {
  StockMovementBucket,
  StockMovementReason,
} from "@shared/enums/domain.enums";

export const STOCK_MOVEMENT_RECORDER = Symbol("STOCK_MOVEMENT_RECORDER");

export interface StockMovementDraft {
  inventoryItemId: number;
  locationId: number;
  movementType: StockMovementReason;
  bucket: StockMovementBucket;
  /** Signed change applied to the bucket. Never zero — skip no-op movements. */
  deltaQty: number;
  /** Post-movement on-hand balance; only for ON_HAND movements. */
  onHandAfter?: number | null;
  orderId?: number | null;
  shipmentId?: number | null;
  purchaseReceiptId?: number | null;
  stockAdjustmentId?: number | null;
  actorAdminId?: number | null;
  note?: string | null;
}

export interface StockMovementRecorder {
  /**
   * Append ledger rows as part of the caller's transaction.
   *
   * `transaction` is deliberately opaque — typing it would mean importing
   * Sequelize here, and this file has to stay import-free. Callers pass the
   * handle they already hold; the repository narrows it.
   */
  recordMovements(
    drafts: StockMovementDraft[],
    opts: { transaction: unknown },
  ): Promise<void>;
}
