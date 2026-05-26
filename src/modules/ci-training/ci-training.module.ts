import { Module, forwardRef } from "@nestjs/common";
import { CITrainingRepository } from "./infrastructure/repositories/ci-training.repository";
import { CITrainingPurchaseRepository } from "./infrastructure/repositories/ci-training-purchase.repository";
import { CITrainingPurchasePackageRepository } from "./infrastructure/repositories/ci-training-purchase-package.repository";
import { CITrainingPackageAssignmentRepository } from "./infrastructure/repositories/ci-training-package-assignment.repository";
import { CITrainingPackageLevelRepository } from "./infrastructure/repositories/ci-training-package-level.repository";
import { CITrainingSessionRepository } from "./infrastructure/repositories/ci-training-session.repository";
import { CITrainingAssignmentRepository } from "./infrastructure/repositories/ci-training-assignment.repository";
import { CITrainingService } from "./application/services/ci-training.service";
import { CITrainingReadFacade } from "./application/services/ci-training-read.facade";
import { CITrainingEventListener } from "./events/ci-training.listener";
import { AcademicCatalogModule } from "../academic-catalog/academic-catalog.module";
import { FranchiseNetworkModule } from "../franchise-network/franchise-network.module";
import { BillingModule } from "../billing/billing.module";
import { CITrainingFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { CITrainingAdminAuthController } from "./controllers/admin-auth.controller";
import { CITrainingCiAuthController } from "./controllers/ci-auth.controller";

@Module({
  imports: [
    /** Lazy require avoids course-instructor ⇄ ci-training cycle. */
    forwardRef(
      () => require("../course-instructor/course-instructor.module").CourseInstructorModule,
    ),
    forwardRef(() => AcademicCatalogModule),
    /** Lazy require avoids contracting ⇄ ci-training cycle. */
    forwardRef(() => require("../contracting/contracting.module").ContractingModule),
    forwardRef(() => FranchiseNetworkModule),
    forwardRef(() => BillingModule),
  ],
  controllers: [
    CITrainingFranchiseeAuthController,
    CITrainingAdminAuthController,
    CITrainingCiAuthController,
  ],
  providers: [
    CITrainingRepository,
    CITrainingPurchaseRepository,
    CITrainingPurchasePackageRepository,
    CITrainingPackageAssignmentRepository,
    CITrainingPackageLevelRepository,
    CITrainingSessionRepository,
    CITrainingAssignmentRepository,
    CITrainingService,
    CITrainingReadFacade,
    CITrainingEventListener,
  ],
  exports: [CITrainingService, CITrainingReadFacade, CITrainingRepository],
})
export class CITrainingModule {}
