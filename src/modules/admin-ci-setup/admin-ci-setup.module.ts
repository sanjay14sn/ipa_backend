import { Module, forwardRef } from "@nestjs/common";
import { AdminCISetupController } from "./api/controllers/admin-ci-setup.controller";
import { AdminCISetupService } from "./application/services/admin-ci-setup.service";

/**
 * All feature modules are loaded via forwardRef + require() so this module does not
 * participate in CommonJS TDZ cycles (undefined Nest module imports).
 */
@Module({
  imports: [
    forwardRef(
      () => require("../academic-catalog/academic-catalog.module").AcademicCatalogModule,
    ),
    forwardRef(
      () => require("../course-instructor/course-instructor.module").CourseInstructorModule,
    ),
    forwardRef(() => require("../ci-training/ci-training.module").CITrainingModule),
    forwardRef(() => require("../contracting/contracting.module").ContractingModule),
    forwardRef(() => require("../franchise-network/franchise-network.module").FranchiseNetworkModule),
    forwardRef(
      () =>
        require("../partner-identity/partner-identity.module").PartnerIdentityModule,
    ),
    forwardRef(() => require("../receivables/receivables.module").ReceivablesModule),
  ],
  controllers: [AdminCISetupController],
  providers: [AdminCISetupService],
  exports: [AdminCISetupService],
})
export class AdminCISetupModule {}
