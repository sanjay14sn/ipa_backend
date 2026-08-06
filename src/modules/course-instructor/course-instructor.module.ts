import { Module, forwardRef } from "@nestjs/common";
import { AcademicCatalogReadModule } from "@academic-catalog/academic-catalog-read.module";
import { CourseInstructorRepository } from "./infrastructure/repositories/course-instructor.repository";
import { CIService } from "./application/services/ci.service";
import { CourseInstructorReadFacade } from "./application/services/course-instructor-read.facade";
import { CourseInstructorFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { CourseInstructorAdminAuthController } from "./controllers/admin-auth.controller";
import { CISignatureService } from "./application/services/ci-signature.service";
import { FranchiseNetworkModule } from "@franchise-network/franchise-network.module";
import { ContractingModule } from "@contracting/contracting.module";

@Module({
  imports: [
    forwardRef(() => FranchiseNetworkModule),
    forwardRef(() => ContractingModule),
    /** Lazy require avoids ci-training ⇄ course-instructor cycle (undefined `CITrainingModule`). */
    forwardRef(() => require("../ci-training/ci-training.module").CITrainingModule),
    /** Leaf read module — catalog reads without a module edge. */
    AcademicCatalogReadModule,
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
