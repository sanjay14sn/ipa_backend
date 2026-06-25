import { Module } from "@nestjs/common";
import { PlatformAdminPublicController } from "./controllers/public.controller";
import {
  PlatformAdminAdminAuthController,
  PlatformAdminManagementAdminAuthController,
} from "./controllers/admin-auth.controller";
import { AdminRepository } from "./infrastructure/repositories/admin.repository";
import { AdminAuthService } from "./application/services/admin-auth.service";
import { AdminService } from "./application/services/admin.service";
import { AdminReadFacade } from "./application/services/admin-read.facade";
import { AdminDashboardQueryService } from "./application/services/admin-dashboard-query.service";
import { CertificationModule } from "../certification/certification.module";
import { CourseInstructorModule } from "../course-instructor/course-instructor.module";
import { StudentsModule } from "../students/students.module";
import { FranchiseNetworkModule } from "../franchise-network/franchise-network.module";
import { OrderManagementModule } from "../order-management/order-management.module";
import { InventoryManagementModule } from "../inventory-management/inventory-management.module";
import { ProcurementModule } from "../procurement/procurement.module";
import { FulfillmentModule } from "../fulfillment/fulfillment.module";
import { RegionTrackingQueryService } from "./application/services/region-tracking-query.service";
import { RegionTrackingController } from "./controllers/region-tracking.controller";

@Module({
  imports: [
    FranchiseNetworkModule,
    StudentsModule,
    CourseInstructorModule,
    CertificationModule,
    OrderManagementModule,
    InventoryManagementModule,
    ProcurementModule,
    FulfillmentModule,
  ],
  controllers: [
    PlatformAdminPublicController,
    PlatformAdminAdminAuthController,
    PlatformAdminManagementAdminAuthController,
    RegionTrackingController,
  ],
  providers: [
    AdminRepository,
    AdminAuthService,
    AdminService,
    AdminReadFacade,
    AdminDashboardQueryService,
    RegionTrackingQueryService,
  ],
  exports: [AdminRepository, AdminAuthService, AdminService, AdminReadFacade],
})
export class PlatformAdminModule {}
