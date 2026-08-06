import { Module, forwardRef } from "@nestjs/common";
import { ContractingReadModule } from "@contracting/contracting-read.module";
import { FranchiseNetworkReadModule } from "@franchise-network/franchise-network-read.module";
import { AcademicCatalogReadModule } from "@academic-catalog/academic-catalog-read.module";
import { CourseInstructorRepository } from "./infrastructure/repositories/course-instructor.repository";
import { CIService } from "./application/services/ci.service";
import { CourseInstructorReadFacade } from "./application/services/course-instructor-read.facade";
import { CourseInstructorFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { CourseInstructorAdminAuthController } from "./controllers/admin-auth.controller";
import { CISignatureService } from "./application/services/ci-signature.service";
import { ContractingModule } from "@contracting/contracting.module";

@Module({
  imports: [
    /** Leaf: FRANCHISE_READER, no module edge. */
    FranchiseNetworkReadModule,
    /** Leaf: CONTRACTING_READER, no module edge. */
    ContractingReadModule,
    /**
     * Still needed for ONE thing: CIService injects CiAgreementViewService, a
     * contracting BFF composer that fans out across contexts and so cannot live
     * in a leaf. Extracting those composers out of the domain modules is what
     * finally removes this edge.
     */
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
