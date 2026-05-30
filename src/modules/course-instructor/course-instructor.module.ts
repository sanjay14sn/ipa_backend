import { Module, forwardRef } from "@nestjs/common";
import { CourseInstructorRepository } from "./infrastructure/repositories/course-instructor.repository";
import { CIService } from "./application/services/ci.service";
import { CIBulkImportService } from "./application/services/ci-bulk-import.service";
import { CourseInstructorReadFacade } from "./application/services/course-instructor-read.facade";
import { CourseInstructorFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { CourseInstructorAdminAuthController } from "./controllers/admin-auth.controller";
// CI bulk-import is temporarily disabled — the controller import and the
// `CIBulkImportAdminController` entry in `controllers` below are commented
// out. The service + DTOs stay so existing tests keep passing; only the
// HTTP routes are gone (so /admin/course-instructor/bulk-import/* returns 404).
// import { CIBulkImportAdminController } from "./controllers/ci-bulk-import-admin.controller";
import { CiAgreementFullySignedListener } from "./application/listeners/ci-agreement-fully-signed.listener";
import { CISignatureService } from "./application/services/ci-signature.service";
import { FranchiseNetworkModule } from "@franchise-network/franchise-network.module";
import { PartnerIdentityModule } from "@partner-identity/partner-identity.module";
import { ContractingModule } from "@contracting/contracting.module";

@Module({
  imports: [
    forwardRef(() => FranchiseNetworkModule),
    forwardRef(() => PartnerIdentityModule),
    forwardRef(() => ContractingModule),
    /** Lazy require avoids ci-training ⇄ course-instructor cycle (undefined `CITrainingModule`). */
    forwardRef(() => require("../ci-training/ci-training.module").CITrainingModule),
    forwardRef(() => require("../bulk-import/bulk-import.module").BulkImportModule),
    forwardRef(
      () => require("../admin-ci-setup/admin-ci-setup.module").AdminCISetupModule,
    ),
    forwardRef(() => require("../academic-catalog/academic-catalog.module").AcademicCatalogModule),
  ],
  controllers: [
    CourseInstructorFranchiseeAuthController,
    CourseInstructorAdminAuthController,
    // CIBulkImportAdminController, // disabled — see import note above
  ],
  providers: [
    CourseInstructorRepository,
    CIService,
    CIBulkImportService,
    CourseInstructorReadFacade,
    CiAgreementFullySignedListener,
    CISignatureService,
  ],
  exports: [CIService, CourseInstructorReadFacade, CourseInstructorRepository, CISignatureService],
})
export class CourseInstructorModule {}
