import { Module } from "@nestjs/common";
import { StockMovementRepository } from "./infrastructure/repositories/stock-movement.repository";
import { STOCK_MOVEMENT_RECORDER } from "./index-contracts";

/**
 * Inventory-management's dependency-free port surface. A LEAF: `imports: []`.
 *
 * Serves one narrow write — appending stock-movement ledger rows, behind
 * STOCK_MOVEMENT_RECORDER — which fulfillment performs while delivering a
 * shipment. StockMovementRepository's constructor needs only the global
 * SEQUELIZE token, so the repository can be provided here without dragging
 * its owning module along.
 *
 * See franchise-network-read.module.ts for why `imports: []` is the mechanism.
 */
@Module({
  imports: [],
  providers: [
    StockMovementRepository,
    { provide: STOCK_MOVEMENT_RECORDER, useExisting: StockMovementRepository },
  ],
  exports: [STOCK_MOVEMENT_RECORDER],
})
export class InventoryManagementReadModule {}
