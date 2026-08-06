import { Module } from "@nestjs/common";
import { AgreementRepository } from "./infrastructure/repositories/agreement.repository";
import { ContractingReadAdapter } from "./infrastructure/adapters/contracting-read.adapter";
import { CONTRACTING_READER } from "./index-contracts";

/**
 * Read-only surface of the contracting context. A LEAF: `imports: []`.
 *
 * Eleven consumers across eight modules read agreements, and every one of them
 * was importing the whole ContractingModule behind a forwardRef to reach the old
 * read facade. That single habit is what kept contracting inside several import
 * cycles and accounts for the largest block of business-code forwardRefs.
 *
 * Viable because AgreementRepository's constructor is `@Inject("SEQUELIZE")` +
 * PaginationService, both from @Global modules — the same shape that already
 * made CourseInstructorReadModule work.
 */
@Module({
  imports: [],
  providers: [
    AgreementRepository,
    ContractingReadAdapter,
    { provide: CONTRACTING_READER, useExisting: ContractingReadAdapter },
  ],
  exports: [CONTRACTING_READER],
})
export class ContractingReadModule {}
