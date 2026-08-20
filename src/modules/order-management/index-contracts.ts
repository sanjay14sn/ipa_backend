/**
 * The order-management context's cross-module port surface.
 *
 * IMPORT-FREE apart from shared-kernel by rule (`index-contracts-is-leaf`,
 * severity error) — that is what lets OrderManagementReadModule declare
 * `imports: []` and be importable from any direction without forming a cycle.
 *
 * One READ lives here: resolving order ids to their human-facing reference
 * (referenceId + franchise name), which inventory-management needs to label
 * stock-movement ledger rows without importing this module's internals.
 */

export const ORDER_DISPLAY_READER = Symbol("ORDER_DISPLAY_READER");

export interface OrderDisplayRef {
  orderId: number;
  referenceId: string;
  franchiseName: string | null;
}

export interface OrderDisplayReader {
  /** Batch lookup; unknown ids are simply absent from the result. */
  getOrderDisplayRefs(orderIds: number[]): Promise<OrderDisplayRef[]>;
  /**
   * All orders of the franchise, any status — franchise-network's hard-delete
   * guard (a franchise with order history must never be deleted).
   */
  countForFranchise(franchiseId: string): Promise<number>;
}
