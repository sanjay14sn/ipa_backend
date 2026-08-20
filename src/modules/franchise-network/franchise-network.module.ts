import { Module } from "@nestjs/common";
import { ContractingReadModule } from "@contracting/contracting-read.module";
import { PartnerIdentityReadModule } from "@partner-identity/partner-identity-read.module";
import { StudentsReadModule } from "@students/students-read.module";
import { AcademicCatalogReadModule } from "@academic-catalog/academic-catalog-read.module";
import { CourseInstructorReadModule } from "@course-instructor/course-instructor-read.module";
import { OrderManagementReadModule } from "@order-management/order-management-read.module";
import { ProfilePhotoStorageService } from "@infra/uploads/profile-photo-storage.service";
import { FranchiseRepository } from "./infrastructure/repositories/franchise.repository";
import { ProgramRequestRepository } from "./infrastructure/repositories/program-request.repository";
import { AdminRepository } from "../platform-admin/infrastructure/repositories/admin.repository";
import { OrderRepository } from "../order-management/infrastructure/repositories/order.repository";
import { ProgramReadRepository } from "./infrastructure/repositories/program-read.repository";
import { FranchiseNetworkService } from "./application/services/franchise-network.service";
import { FranchiseNetworkReadFacade } from "./application/services/franchise-network-read.facade";
import { FranchiseApplicationService } from "./application/services/franchise-application.service";
import { FranchiseeDashboardService } from "./application/services/franchisee-dashboard.service";
import { AdminSetupService } from "./application/services/admin-setup.service";
import { ProgramRequestService } from "./application/services/program-request.service";
import { FranchiseNetworkEventEmitter } from "./events/franchise-network.emitter";
import { AgreementActivatedListener } from "./application/listeners/agreement-activated.listener";
import { ContractingModule } from "../contracting/contracting.module";
import { ReceivablesModule } from "../receivables/receivables.module";
import { FranchiseNetworkPublicController } from "./controllers/public.controller";
import {
  FranchiseNetworkFranchiseeAuthController,
  FranchiseNetworkFranchiseeDashboardController,
} from "./controllers/franchisee-auth.controller";
import { FranchiseNetworkAdminAuthController } from "./controllers/admin-auth.controller";
import { FranchiseNetworkBothAuthController } from "./controllers/both-auth.controller";
import {
  AdminFranchiseSetupController,
  AdminCISetupController,
} from "./controllers/admin-setup.controller";
import { ProgramRequestFranchiseeController } from "./controllers/program-request-franchisee.controller";
import { ProgramRequestAdminController } from "./controllers/program-request-admin.controller";
import { BillingModule } from "../billing/billing.module";
import { CourseInstructorModule } from "../course-instructor/course-instructor.module";
import { CITrainingModule } from "../ci-training/ci-training.module";

@Module({
  imports: [
    /** Leaf: CONTRACTING_READER, no module edge. */
    ContractingReadModule,
    ContractingModule,
    PartnerIdentityReadModule,
    /** Still needed for COMMANDS: AdminSetupService provisions franchisees. */
    ReceivablesModule,
    BillingModule,
    /** Leaf: supplies COURSE_INSTRUCTOR_READER with no module edge. */
    CourseInstructorReadModule,
    CourseInstructorModule,
    CITrainingModule,
    /** Leaf read module — catalog reads without a module edge. */
    AcademicCatalogReadModule,
    /** Leaf: StudentsReadFacade.getDashboardCounts + STUDENTS_READER. */
    StudentsReadModule,
    /** Leaf: ORDER_DISPLAY_READER, for the franchise hard-delete order guard. */
    OrderManagementReadModule,
  ],
  controllers: [
    FranchiseNetworkPublicController,
    FranchiseNetworkFranchiseeAuthController,
    FranchiseNetworkFranchiseeDashboardController,
    FranchiseNetworkAdminAuthController,
    FranchiseNetworkBothAuthController,
    AdminFranchiseSetupController,
    AdminCISetupController,
    ProgramRequestFranchiseeController,
    ProgramRequestAdminController,
  ],
  providers: [
    FranchiseRepository,
    ProgramRequestRepository,
    AdminRepository,
    // Order counts for the franchisee dashboard; provided directly (ctor only
    // needs the global SEQUELIZE token) to avoid an order-management module
    // cycle — same pattern as AdminRepository above.
    OrderRepository,
    ProgramReadRepository,
    ProfilePhotoStorageService,
    FranchiseNetworkEventEmitter,
    AgreementActivatedListener,
    FranchiseNetworkService,
    FranchiseNetworkReadFacade,
    FranchiseApplicationService,
    FranchiseeDashboardService,
    AdminSetupService,
    ProgramRequestService,
  ],
  exports: [
    FranchiseNetworkService,
    FranchiseNetworkReadFacade,
    FranchiseRepository,
    ProgramRequestService,
  ],
})
export class FranchiseNetworkModule {}
