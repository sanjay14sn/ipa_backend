import { Module } from "@nestjs/common";
import { CommunicationsEventListener } from "./application/listeners/communications.listener";
import { NotificationStreamService } from "./application/services/notification-stream.service";
import { NotificationDispatchService } from "./application/services/notification-dispatch.service";
import { CommunicationsFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { CommunicationsAdminAuthController } from "./controllers/admin-auth.controller";
import { CommunicationsCiAuthController } from "./controllers/ci-auth.controller";
import { ParentMessagingController } from "./controllers/parent-messaging.controller";
import { CiMessagingController } from "./controllers/ci-messaging.controller";
import { CiMessagingService } from "./application/services/ci-messaging.service";
import { StudentMessagingController } from "./controllers/student-messaging.controller";
import { StudentMessagingService } from "./application/services/student-messaging.service";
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
    CiMessagingController,
    StudentMessagingController,
  ],
  providers: [
    CommunicationsEventListener,
    NotificationDispatchService,
    NotificationRepository,
    NotificationStreamService,
    NotificationService,
    CiMessagingService,
    StudentMessagingService,
    MessagingGateway,
  ],
  exports: [NotificationService, MessagingGateway],
})
export class CommunicationsModule {}
