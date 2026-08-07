import { Module } from "@nestjs/common";
import { ContractingReadModule } from "@contracting/contracting-read.module";
import { ReceivablePlanRepository } from "./infrastructure/repositories/receivable-plan.repository";
import { ReceivablesReadAdapter } from "./infrastructure/adapters/receivables-read.adapter";
import { RECEIVABLES_READER } from "./index-contracts";

/**
 * Read-only surface of receivables.
 *
 * Imports one thing, and it is itself a leaf (`ContractingReadModule` has
 * `imports: []`), so this cannot participate in a cycle either — parties resolve
 * through the agreement, which is contracting's data.
 *
 * Exists so billing can price a checkout without importing ReceivablesModule,
 * which receivables commands back for manual payment recording. That mutual
 * import was the billing <-> receivables cycle.
 */
@Module({
  imports: [ContractingReadModule],
  providers: [
    ReceivablePlanRepository,
    ReceivablesReadAdapter,
    { provide: RECEIVABLES_READER, useExisting: ReceivablesReadAdapter },
  ],
  exports: [RECEIVABLES_READER],
})
export class ReceivablesReadModule {}
