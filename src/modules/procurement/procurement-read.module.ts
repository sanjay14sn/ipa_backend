import { Module } from "@nestjs/common";
import { ProcurementReadRepository } from "./infrastructure/repositories/procurement-read.repository";
import { RECEIPT_DISPLAY_READER } from "./index-contracts";

/**
 * Procurement's dependency-free port surface. A LEAF: `imports: []`.
 *
 * Serves RECEIPT_DISPLAY_READER — receipt id → PO reference + supplier name —
 * which inventory-management uses to label stock-movement ledger rows.
 * ProcurementReadRepository has no constructor dependencies at all, so it can
 * be provided here without dragging its owning module along.
 *
 * See franchise-network-read.module.ts for why `imports: []` is the mechanism.
 */
@Module({
  imports: [],
  providers: [
    ProcurementReadRepository,
    { provide: RECEIPT_DISPLAY_READER, useExisting: ProcurementReadRepository },
  ],
  exports: [RECEIPT_DISPLAY_READER],
})
export class ProcurementReadModule {}
