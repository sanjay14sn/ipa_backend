import { Module } from "@nestjs/common";
import { CommunicationsEventListener } from "./application/listeners/communications.listener";
import { NotificationStreamService } from "./application/services/notification-stream.service";
import { NotificationDispatchService } from "./application/services/notification-dispatch.service";
import { CommunicationsFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { CommunicationsAdminAuthController } from "./controllers/admin-auth.controller";
import { CommunicationsCiAuthController } from "./controllers/ci-auth.controller";
import { ParentMessagingController } from "./controllers/parent-messaging.controller";
import { MessagingGateway } from "./infrastructure/messaging.gateway";
import { NotificationRepository } from "./infrastructure/repositories/notification.repository";
import { NotificationService } from "./application/services/notification.service";
import { PartnerIdentityModule } from "@partner-identity/partner-identity.module";
import { CourseInstructorReadModule } from "@course-instructor/course-instructor-read.module";
import { PlatformAdminModule } from "../platform-admin/platform-admin.module";

@Module({
  imports: [
    PartnerIdentityModule,
    PlatformAdminModule,
    CourseInstructorReadModule,
  ],
  controllers: [
    CommunicationsFranchiseeAuthController,
    CommunicationsAdminAuthController,
    CommunicationsCiAuthController,
    ParentMessagingController,
  ],
  providers: [
    CommunicationsEventListener,
    NotificationDispatchService,
    NotificationRepository,
    NotificationStreamService,
    NotificationService,
    MessagingGateway,
  ],
  exports: [NotificationService, MessagingGateway],
})
export class CommunicationsModule {}
