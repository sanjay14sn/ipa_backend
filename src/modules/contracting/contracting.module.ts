import { Module, forwardRef } from "@nestjs/common";
import { CourseInstructorModule } from "../course-instructor/course-instructor.module";
import { AgreementRepository } from "./infrastructure/repositories/agreement.repository";
import { CIAgreementRepository } from "./infrastructure/repositories/ci-agreement.repository";
import { AgreementSignatureAuditRepository } from "./infrastructure/repositories/agreement-signature-audit.repository";
import { AgreementSignatureAuditService } from "./application/services/agreement-signature-audit.service";
import { AgreementsService } from "./application/services/agreements.service";
import { AgreementSwitcherService } from "./application/services/agreement-switcher.service";
import { CIAgreementsService } from "./application/services/ci-agreements.service";
import { AgreementsEventEmitter } from "./events/agreements.emitter";
import { BillingModule } from "../billing/billing.module";
import { FranchiseNetworkModule } from "../franchise-network/franchise-network.module";
import { FranchiseOnboardingModule } from "../franchise-onboarding/franchise-onboarding.module";
import { ReceivablesModule } from "../receivables/receivables.module";
import { PartnerIdentityModule } from "../partner-identity/partner-identity.module";
import { ContractingAdminAuthController } from "./controllers/admin-auth.controller";
import { ContractingFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { ContractingFranchiseeCiAgreementController } from "./controllers/franchisee-ci-agreement.controller";
import { ContractingCiAuthController } from "./controllers/ci-auth.controller";
import { ContractingAdminCiAgreementController } from "./controllers/admin-ci-agreement.controller";
import { AgreementDetailViewService } from "./application/services/agreement-detail-view.service";
import { AgreementScheduleBDataService } from "./application/services/agreement-schedule-b-data.service";
import { AgreementContentResolverService } from "./application/services/agreement-content-resolver.service";
import { AgreementScheduleBPdfService } from "./application/services/agreement-schedule-b-pdf.service";
import { ContractingReadFacade } from "./application/services/contracting-read.facade";
import { IssueCiAgreementListener } from "./application/listeners/issue-ci-agreement.listener";
import { FranchiseApprovedListener } from "./application/listeners/franchise-approved.listener";
import { FranchiseApplicationSubmittedListener } from "./application/listeners/franchise-application-submitted.listener";
import { RecordSignedPdfHashListener } from "./application/listeners/record-signed-pdf-hash.listener";
import { AgreementExpiryService } from "./application/services/agreement-expiry.service";
import { AgreementExpirySchedulerService } from "./application/services/agreement-expiry-scheduler.service";

@Module({
  imports: [
    forwardRef(() => BillingModule),
    forwardRef(() => FranchiseNetworkModule),
    forwardRef(() => FranchiseOnboardingModule),
    /** Lazy require breaks operations ⇄ contracting cycle (undefined `AcademicCatalogModule` / `OperationsModule`). */
    forwardRef(() => require("../operations/operations.module").OperationsModule),
    /** Program agreement templates live in academic-catalog; lazy require avoids static cycles. */
    forwardRef(
      () =>
        require("../academic-catalog/academic-catalog.module")
          .AcademicCatalogModule,
    ),
    forwardRef(() => ReceivablesModule),
    /** Lazy require breaks contracting ⇄ ci-training cycle. */
    forwardRef(() => require("../ci-training/ci-training.module").CITrainingModule),
    forwardRef(() => PartnerIdentityModule),
    forwardRef(() => CourseInstructorModule),
  ],
  controllers: [
    ContractingAdminAuthController,
    ContractingAdminCiAgreementController,
    ContractingFranchiseeAuthController,
    ContractingFranchiseeCiAgreementController,
    ContractingCiAuthController,
  ],
  providers: [
    AgreementRepository,
    CIAgreementRepository,
    AgreementSignatureAuditRepository,
    AgreementSignatureAuditService,
    AgreementsEventEmitter,
    AgreementsService,
    AgreementSwitcherService,
    CIAgreementsService,
    AgreementDetailViewService,
    AgreementScheduleBDataService,
    AgreementContentResolverService,
    AgreementScheduleBPdfService,
    ContractingReadFacade,
    IssueCiAgreementListener,
    FranchiseApprovedListener,
    FranchiseApplicationSubmittedListener,
    RecordSignedPdfHashListener,
    AgreementExpiryService,
    AgreementExpirySchedulerService,
  ],
  exports: [
    AgreementsService,
    AgreementSwitcherService,
    CIAgreementsService,
    AgreementSignatureAuditService,
    AgreementsEventEmitter,
    AgreementDetailViewService,
    AgreementScheduleBDataService,
    AgreementScheduleBPdfService,
    ContractingReadFacade,
  ],
})
export class ContractingModule {}
