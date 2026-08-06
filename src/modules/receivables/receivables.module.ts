import { Module, forwardRef } from "@nestjs/common";
import { ContractingReadModule } from "@contracting/contracting-read.module";
import { BillingModule } from "../billing/billing.module";
import { ContractingModule } from "../contracting/contracting.module";
import { ReceivablePlanService } from "./application/services/receivable-plan.service";
import { ReceivablesReadFacade } from "./application/services/receivables-read.facade";
import { ReceivablesEventEmitter } from "./application/services/receivables.emitter";
import { ReceivableSchedulerService } from "./application/services/receivable-scheduler.service";
import { ReceivablesAgreementIssuedListener } from "./application/listeners/agreement-issued.listener";
import { ReceivablesAgreementLifecycleListener } from "./application/listeners/agreement-lifecycle.listener";
import { ReceivablesBillingPaymentCapturedListener } from "./application/listeners/billing-payment-captured.listener";
import { ReceivablePlanRepository } from "./infrastructure/repositories/receivable-plan.repository";
import { ReceivableActionRepository } from "./infrastructure/repositories/receivable-action.repository";
import { ReceivablesAdminAuthController } from "./controllers/admin-auth.controller";
import { ReceivablesFranchiseeAuthController } from "./controllers/franchisee-auth.controller";

@Module({
  imports: [
    /** Leaf: CONTRACTING_READER, no module edge. */
    ContractingReadModule,
    forwardRef(() => ContractingModule),
    forwardRef(() => BillingModule),
  ],
  controllers: [
    ReceivablesAdminAuthController,
    ReceivablesFranchiseeAuthController,
  ],
  providers: [
    ReceivablePlanRepository,
    ReceivableActionRepository,
    ReceivablePlanService,
    ReceivablesReadFacade,
    ReceivablesEventEmitter,
    ReceivableSchedulerService,
    ReceivablesAgreementIssuedListener,
    ReceivablesAgreementLifecycleListener,
    ReceivablesBillingPaymentCapturedListener,
  ],
  exports: [ReceivablePlanService, ReceivablesReadFacade],
})
export class ReceivablesModule {}
