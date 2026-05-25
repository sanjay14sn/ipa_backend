import { Module, forwardRef } from "@nestjs/common";
import { BillingModule } from "../billing/billing.module";
import { ContractingModule } from "../contracting/contracting.module";
import { ReceivableTemplateService } from "./application/services/receivable-template.service";
import { ReceivablePlanService } from "./application/services/receivable-plan.service";
import { ReceivablesReadFacade } from "./application/services/receivables-read.facade";
import { ReceivablesEventEmitter } from "./application/services/receivables.emitter";
import { ReceivableSchedulerService } from "./application/services/receivable-scheduler.service";
import { ReceivablesAgreementIssuedListener } from "./application/listeners/agreement-issued.listener";
import { ReceivablesBillingPaymentCapturedListener } from "./application/listeners/billing-payment-captured.listener";
import { ReceivableTemplateRepository } from "./infrastructure/repositories/receivable-template.repository";
import { ReceivablePlanRepository } from "./infrastructure/repositories/receivable-plan.repository";
import { ReceivableActionRepository } from "./infrastructure/repositories/receivable-action.repository";
import { ReceivablesAdminAuthController } from "./controllers/admin-auth.controller";
import { ReceivablesFranchiseeAuthController } from "./controllers/franchisee-auth.controller";

@Module({
  imports: [
    forwardRef(() => ContractingModule),
    forwardRef(() => BillingModule),
  ],
  controllers: [
    ReceivablesAdminAuthController,
    ReceivablesFranchiseeAuthController,
  ],
  providers: [
    ReceivableTemplateRepository,
    ReceivablePlanRepository,
    ReceivableActionRepository,
    ReceivableTemplateService,
    ReceivablePlanService,
    ReceivablesReadFacade,
    ReceivablesEventEmitter,
    ReceivableSchedulerService,
    ReceivablesAgreementIssuedListener,
    ReceivablesBillingPaymentCapturedListener,
  ],
  exports: [
    ReceivableTemplateService,
    ReceivablePlanService,
    ReceivablesReadFacade,
  ],
})
export class ReceivablesModule {}
