import { Module } from "@nestjs/common";
import { CommunicationsEventListener } from "./application/listeners/communications.listener";
import { NotificationStreamService } from "./application/services/notification-stream.service";
import { NotificationDispatchService } from "./application/services/notification-dispatch.service";
import { CommunicationsFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { CommunicationsAdminAuthController } from "./controllers/admin-auth.controller";
import { CommunicationsCiAuthController } from "./controllers/ci-auth.controller";
import { NotificationRepository } from "./infrastructure/repositories/notification.repository";
import { NotificationService } from "./application/services/notification.service";
import { PartnerIdentityModule } from "@partner-identity/partner-identity.module";
import { CourseInstructorReadModule } from "@course-instructor/course-instructor-read.module";
import { PlatformAdminModule } from "../platform-admin/platform-admin.module";

@Module({
  imports: [
    PartnerIdentityModule,
    PlatformAdminModule,
    /**
     * A LEAF (`imports: []`) — supplies COURSE_INSTRUCTOR_READER so expiry mail
     * can resolve an instructor's address without a module edge to the
     * course-instructor root. A graph sink cannot form a cycle.
     */
    CourseInstructorReadModule,
  ],
  controllers: [
    CommunicationsFranchiseeAuthController,
    CommunicationsAdminAuthController,
    CommunicationsCiAuthController,
  ],
  providers: [
    CommunicationsEventListener,
    NotificationDispatchService,
    NotificationRepository,
    NotificationStreamService,
    NotificationService,
  ],
  exports: [NotificationService],
})
export class CommunicationsModule {}
