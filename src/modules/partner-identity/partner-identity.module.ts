import { Module, forwardRef } from "@nestjs/common";
import { FranchiseeRepository } from "./infrastructure/repositories/franchisee.repository";
import { FranchiseeAuthService } from "./application/services/franchisee-auth.service";
import { FranchiseeService } from "./application/services/franchisee.service";
import { FranchiseeSignatureService } from "./application/services/franchisee-signature.service";
import { SignatureSanitizerService } from "./application/services/signature-sanitizer.service";
import { FranchiseNetworkModule } from "../franchise-network/franchise-network.module";
import { IssueFranchiseeCredentialsListener } from "./application/listeners/issue-franchisee-credentials.listener";
import { IssueCourseInstructorCredentialsListener } from "./application/listeners/issue-course-instructor-credentials.listener";
import { PartnerIdentityPublicController } from "./controllers/public.controller";
import { PartnerIdentityFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { CourseInstructorAuthService } from "./application/services/course-instructor-auth.service";
import { PartnerIdentityCourseInstructorPublicController } from "./controllers/course-instructor-public.controller";
import { PartnerIdentityCourseInstructorAuthController } from "./controllers/course-instructor-auth.controller";
import { CourseInstructorIdentityRepository } from "./infrastructure/repositories/course-instructor-identity.repository";
import { PartnerIdentityReadFacade } from "./application/services/partner-identity-read.facade";
import { CourseInstructorModule } from "../course-instructor/course-instructor.module";

@Module({
  imports: [
    forwardRef(() => FranchiseNetworkModule),
    forwardRef(() => CourseInstructorModule),
  ],
  controllers: [
    PartnerIdentityPublicController,
    PartnerIdentityFranchiseeAuthController,
    PartnerIdentityCourseInstructorPublicController,
    PartnerIdentityCourseInstructorAuthController,
  ],
  providers: [
    FranchiseeRepository,
    CourseInstructorIdentityRepository,
    FranchiseeAuthService,
    FranchiseeService,
    FranchiseeSignatureService,
    SignatureSanitizerService,
    PartnerIdentityReadFacade,
    IssueFranchiseeCredentialsListener,
    IssueCourseInstructorCredentialsListener,
    CourseInstructorAuthService,
  ],
  exports: [
    FranchiseeRepository,
    CourseInstructorIdentityRepository,
    FranchiseeService,
    FranchiseeAuthService,
    FranchiseeSignatureService,
    SignatureSanitizerService,
    CourseInstructorAuthService,
    PartnerIdentityReadFacade,
  ],
})
export class PartnerIdentityModule {}
