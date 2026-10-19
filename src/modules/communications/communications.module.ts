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
import { PushTokenService } from "./application/services/push-token.service";
import { PushTokenController } from "./controllers/push-token.controller";
import { StudentNotificationController } from "./controllers/student-notification.controller";
import { StudentAlertService } from "./application/services/student-alert.service";
import { DevicePushTokenRepository } from "./infrastructure/repositories/device-push-token.repository";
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
    PushTokenController,
    StudentNotificationController,
  ],
  providers: [
    CommunicationsEventListener,
    NotificationDispatchService,
    NotificationRepository,
    NotificationStreamService,
    NotificationService,
    CiMessagingService,
    StudentMessagingService,
    DevicePushTokenRepository,
    PushTokenService,
    StudentAlertService,
    MessagingGateway,
  ],
  exports: [NotificationService, StudentAlertService, MessagingGateway],
})
export class CommunicationsModule {}
