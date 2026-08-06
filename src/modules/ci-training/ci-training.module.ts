import { Module, forwardRef } from "@nestjs/common";
import { ContractingReadModule } from "@contracting/contracting-read.module";
import { FranchiseNetworkReadModule } from "@franchise-network/franchise-network-read.module";
import { AcademicCatalogReadModule } from "@academic-catalog/academic-catalog-read.module";
import { CourseInstructorReadModule } from "@course-instructor/course-instructor-read.module";
import { CITrainingRepository } from "./infrastructure/repositories/ci-training.repository";
import { CITrainingSessionRepository } from "./infrastructure/repositories/ci-training-session.repository";
import { CITrainingAssignmentRepository } from "./infrastructure/repositories/ci-training-assignment.repository";
import { CITrainingService } from "./application/services/ci-training.service";
import { CITrainingReadFacade } from "./application/services/ci-training-read.facade";
import { CITrainingEventListener } from "./events/ci-training.listener";
import { CITrainingEventEmitter } from "./events/ci-training.emitter";
import { CITrainingReceivablesItemSettledListener } from "./events/receivables-item-settled.listener";
import { BillingModule } from "../billing/billing.module";
import { CITrainingFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { CITrainingAdminAuthController } from "./controllers/admin-auth.controller";
import { CITrainingCiAuthController } from "./controllers/ci-auth.controller";

@Module({
  imports: [
    /**
     * Was a lazy `require()` + forwardRef to dodge the course-instructor ⇄
     * ci-training cycle. The leaf read module has no imports, so a plain static
     * import is safe — this is what the ports are for.
     */
    CourseInstructorReadModule,
    /** Leaf read module — catalog reads without a module edge. */
    AcademicCatalogReadModule,
    /** Lazy require avoids contracting ⇄ ci-training cycle. */
    /** Leaf: CONTRACTING_READER, no module edge. */
    ContractingReadModule,
    /** Leaf: FRANCHISE_READER, no module edge. */
    FranchiseNetworkReadModule,
    forwardRef(() => BillingModule),
    /** Lazy require avoids receivables → contracting ⇄ ci-training cycle. */
    forwardRef(() => require("../receivables/receivables.module").ReceivablesModule),
  ],
  controllers: [
    CITrainingFranchiseeAuthController,
    CITrainingAdminAuthController,
    CITrainingCiAuthController,
  ],
  providers: [
    CITrainingRepository,
    CITrainingSessionRepository,
    CITrainingAssignmentRepository,
    CITrainingService,
    CITrainingReadFacade,
    CITrainingEventListener,
    CITrainingEventEmitter,
    CITrainingReceivablesItemSettledListener,
  ],
  exports: [CITrainingService, CITrainingReadFacade, CITrainingRepository],
})
export class CITrainingModule {}
