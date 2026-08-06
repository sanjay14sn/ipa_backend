import { Module, forwardRef } from "@nestjs/common";
import { FranchiseNetworkReadModule } from "@franchise-network/franchise-network-read.module";
import { PartnerIdentityReadModule } from "@partner-identity/partner-identity-read.module";
import { AcademicCatalogReadModule } from "@academic-catalog/academic-catalog-read.module";
import { CourseInstructorModule } from "../course-instructor/course-instructor.module";
import { CourseInstructorReadModule } from "@course-instructor/course-instructor-read.module";
import { AgreementRepository } from "./infrastructure/repositories/agreement.repository";
import { AgreementSignatureAuditRepository } from "./infrastructure/repositories/agreement-signature-audit.repository";
import { AgreementSignatureAuditService } from "./application/services/agreement-signature-audit.service";
import { AgreementsService } from "./application/services/agreements.service";
import { AgreementSigningService } from "./application/services/agreement-signing.service";
import { AgreementSwitcherService } from "./application/services/agreement-switcher.service";
import { CiAgreementViewService } from "./application/services/ci-agreement-view.service";
import { AgreementsEventEmitter } from "./events/agreements.emitter";
import { BillingModule } from "../billing/billing.module";
import { FranchiseNetworkModule } from "../franchise-network/franchise-network.module";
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
import { RecordSignedPdfHashListener } from "./application/listeners/record-signed-pdf-hash.listener";
import { AgreementPaymentListener } from "./application/listeners/agreement-payment.listener";
import { AgreementExpiryService } from "./application/services/agreement-expiry.service";
import { AgreementExpirySchedulerService } from "./application/services/agreement-expiry-scheduler.service";

@Module({
  imports: [
    forwardRef(() => BillingModule),
    /** Leaf: FRANCHISE_READER, no module edge. */
    FranchiseNetworkReadModule,
    /** Still needed: FranchiseRepository + ProgramRequestService reads. */
    forwardRef(() => FranchiseNetworkModule),
    /** Leaf read module — catalog reads without a module edge. */
    AcademicCatalogReadModule,
    forwardRef(() => ReceivablesModule),
    PartnerIdentityReadModule,
    /** Still needed for COMMANDS: signature capture writes franchisee rows. */
    forwardRef(() => PartnerIdentityModule),
    forwardRef(() => CourseInstructorModule),
    // Leaf: supplies COURSE_INSTRUCTOR_READER without a module edge.
    CourseInstructorReadModule,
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
    AgreementSignatureAuditRepository,
    AgreementSignatureAuditService,
    AgreementsEventEmitter,
    AgreementsService,
    AgreementSigningService,
    AgreementSwitcherService,
    CiAgreementViewService,
    AgreementDetailViewService,
    AgreementScheduleBDataService,
    AgreementContentResolverService,
    AgreementScheduleBPdfService,
    ContractingReadFacade,
    IssueCiAgreementListener,
    FranchiseApprovedListener,
    RecordSignedPdfHashListener,
    AgreementPaymentListener,
    AgreementExpiryService,
    AgreementExpirySchedulerService,
  ],
  exports: [
    AgreementsService,
    AgreementSwitcherService,
    CiAgreementViewService,
    AgreementSignatureAuditService,
    AgreementsEventEmitter,
    AgreementDetailViewService,
    AgreementScheduleBDataService,
    AgreementScheduleBPdfService,
    ContractingReadFacade,
  ],
})
export class ContractingModule {}
