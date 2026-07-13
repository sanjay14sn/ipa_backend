import { Module, forwardRef } from "@nestjs/common";
import { CourseInstructorRepository } from "./infrastructure/repositories/course-instructor.repository";
import { CIService } from "./application/services/ci.service";
import { CourseInstructorReadFacade } from "./application/services/course-instructor-read.facade";
import { CourseInstructorFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { CourseInstructorAdminAuthController } from "./controllers/admin-auth.controller";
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
    forwardRef(() => require("../academic-catalog/academic-catalog.module").AcademicCatalogModule),
  ],
  controllers: [
    CourseInstructorFranchiseeAuthController,
    CourseInstructorAdminAuthController,
  ],
  providers: [
    CourseInstructorRepository,
    CIService,
    CourseInstructorReadFacade,
    CISignatureService,
  ],
  exports: [CIService, CourseInstructorReadFacade, CourseInstructorRepository, CISignatureService],
})
export class CourseInstructorModule {}
