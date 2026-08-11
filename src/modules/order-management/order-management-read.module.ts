import { Module } from "@nestjs/common";
import { OrderRepository } from "./infrastructure/repositories/order.repository";
import { ORDER_DISPLAY_READER } from "./index-contracts";

/**
 * Order-management's dependency-free port surface. A LEAF: `imports: []`.
 *
 * Serves ORDER_DISPLAY_READER — order id → referenceId + franchise name —
 * which inventory-management uses to label stock-movement ledger rows.
 * OrderRepository's constructor needs only the global SEQUELIZE token, so the
 * repository can be provided here without dragging its owning module along.
 *
 * See franchise-network-read.module.ts for why `imports: []` is the mechanism.
 */
@Module({
  imports: [],
  providers: [
    OrderRepository,
    { provide: ORDER_DISPLAY_READER, useExisting: OrderRepository },
  ],
  exports: [ORDER_DISPLAY_READER],
})
export class OrderManagementReadModule {}
