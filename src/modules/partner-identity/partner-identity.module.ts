import { Module } from "@nestjs/common";
import { FranchiseeRepository } from "./infrastructure/repositories/franchisee.repository";
import { FranchiseeAuthService } from "./application/services/franchisee-auth.service";
import { FranchiseeService } from "./application/services/franchisee.service";
import { FranchiseeSignatureService } from "./application/services/franchisee-signature.service";
import { SignatureSanitizerService } from "./application/services/signature-sanitizer.service";
import { FranchiseNetworkReadModule } from "@franchise-network/franchise-network-read.module";
import { FranchiseNetworkModule } from "@franchise-network/franchise-network.module";
import { IssueFranchiseeCredentialsListener } from "./application/listeners/issue-franchisee-credentials.listener";
import { IssueCourseInstructorCredentialsListener } from "./application/listeners/issue-course-instructor-credentials.listener";
import { PartnerIdentityPublicController } from "./controllers/public.controller";
import { PartnerIdentityFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { CourseInstructorAuthService } from "./application/services/course-instructor-auth.service";
import { PartnerIdentityCourseInstructorPublicController } from "./controllers/course-instructor-public.controller";
import { PartnerIdentityCourseInstructorAuthController } from "./controllers/course-instructor-auth.controller";
import { PartnerIdentityReadFacade } from "./application/services/partner-identity-read.facade";
import { ProfilePhotoStorageService } from "@infra/uploads/profile-photo-storage.service";
import { CourseInstructorModule } from "../course-instructor/course-instructor.module";

@Module({
  imports: [
    // Leaf read module — no forwardRef needed, and no cycle: it imports nothing.
    // FranchiseeService and FranchiseeAuthService inject FRANCHISE_READER from it.
    FranchiseNetworkReadModule,
    // Still required for ONE thing: PartnerIdentityFranchiseeAuthController
    // injects FranchiseNetworkReadFacade for franchiseContextForFranchisee,
    // which composes franchise + contracting agreements + catalog programs. That
    // is a cross-context read composition, so it cannot live in a leaf module.
    // Relocating those compositions out of the domain modules is what finally
    // removes this import — and with it the partner-identity ⇄ franchise-network
    // cycle.
    FranchiseNetworkModule,
    CourseInstructorModule,
  ],
  controllers: [
    PartnerIdentityPublicController,
    PartnerIdentityFranchiseeAuthController,
    PartnerIdentityCourseInstructorPublicController,
    PartnerIdentityCourseInstructorAuthController,
  ],
  providers: [
    FranchiseeRepository,
    FranchiseeAuthService,
    FranchiseeService,
    FranchiseeSignatureService,
    SignatureSanitizerService,
    ProfilePhotoStorageService,
    PartnerIdentityReadFacade,
    IssueFranchiseeCredentialsListener,
    IssueCourseInstructorCredentialsListener,
    CourseInstructorAuthService,
  ],
  exports: [
    FranchiseeRepository,
    FranchiseeService,
    FranchiseeAuthService,
    FranchiseeSignatureService,
    SignatureSanitizerService,
    CourseInstructorAuthService,
    PartnerIdentityReadFacade,
  ],
})
export class PartnerIdentityModule {}
