import { Module } from "@nestjs/common";
import { FranchiseNetworkReadModule } from "@franchise-network/franchise-network-read.module";
import { CITrainingModule } from "../ci-training/ci-training.module";
import { StudentsModule } from "../students/students.module";
import { AcademicCatalogModule } from "../academic-catalog/academic-catalog.module";
import { OrderManagementModule } from "../order-management/order-management.module";
import { CertificateTemplateRepository } from "./infrastructure/repositories/certificate-template.repository";
import { CertificateTemplateLevelRepository } from "./infrastructure/repositories/certificate-template-level.repository";
import { CertificateIssuanceService } from "./application/services/certificate-issuance.service";
import { CertificateTemplateService } from "./application/services/certificate-template.service";
import { CertificateLevelService } from "./application/services/certificate-level.service";
import { CertificateDispatchService } from "./application/services/certificate-dispatch.service";
import { CertificatePdfMergeService } from "./application/services/certificate-pdf-merge.service";
import { DispatchOrderCancelledListener } from "./application/listeners/dispatch-order-cancelled.listener";
import { CertificationFranchiseeController } from "./controllers/franchisee-auth.controller";
import { CertificationAdminController } from "./controllers/admin-auth.controller";
import { CertificatePdfRendererService } from "./application/services/certificate-pdf-renderer.service";

@Module({
  // OrderManagementModule imports StudentsModule (not Certification), so adding
  // it here is non-circular. The dispatch service needs OrderRepository and
  // ShipmentReadRepository — both exported by OrderManagementModule.
  // FranchiseNetworkReadModule is a leaf (imports: []) — safe from any
  // direction; provides FRANCHISE_READER for the request-notification's
  // franchise-name enrichment.
  imports: [
    StudentsModule,
    CITrainingModule,
    AcademicCatalogModule,
    OrderManagementModule,
    FranchiseNetworkReadModule,
  ],
  controllers: [
    CertificationFranchiseeController,
    CertificationAdminController,
  ],
  providers: [
    CertificateTemplateRepository,
    CertificateTemplateLevelRepository,
    CertificateIssuanceService,
    CertificateTemplateService,
    CertificateLevelService,
    CertificatePdfMergeService,
    CertificateDispatchService,
    CertificatePdfRendererService,
    // Listens for ORDER_MANAGEMENT_ORDER_CANCELLED and reverts SLP dispatch
    // state for cancelled CERTIFICATE_DISPATCH orders.
    DispatchOrderCancelledListener,
  ],
  exports: [CertificateIssuanceService, CertificateDispatchService],
})
export class CertificationModule {}
