import { Module } from "@nestjs/common";
import { CommunicationsEventListener } from "./application/listeners/communications.listener";
import { NotificationEventListener } from "./application/listeners/notification.listener";
import { CertificateIssuedListener } from "./application/listeners/certificate-issued.listener";
import { StreamCertificateIssuedListener } from "./application/listeners/stream-certificate-issued.listener";
import { NotificationStreamService } from "./application/services/notification-stream.service";
import { CommunicationsFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { CommunicationsAdminAuthController } from "./controllers/admin-auth.controller";
import { NotificationRepository } from "./infrastructure/repositories/notification.repository";
import { NotificationService } from "./application/services/notification.service";
import { PartnerIdentityModule } from "@partner-identity/partner-identity.module";
import { PlatformAdminModule } from "../platform-admin/platform-admin.module";

@Module({
  imports: [PartnerIdentityModule, PlatformAdminModule],
  controllers: [
    CommunicationsFranchiseeAuthController,
    CommunicationsAdminAuthController,
  ],
  providers: [
    CommunicationsEventListener,
    NotificationEventListener,
    CertificateIssuedListener,
    StreamCertificateIssuedListener,
    NotificationRepository,
    NotificationStreamService,
    NotificationService,
  ],
  exports: [NotificationService],
})
export class CommunicationsModule {}
