import { Module, forwardRef } from '@nestjs/common';
import { CourseInstructorRepository } from './infrastructure/repositories/course-instructor.repository';
import { CIService } from './application/services/ci.service';
import { CourseInstructorReadFacade } from './application/services/course-instructor-read.facade';
import { CourseInstructorFranchiseeAuthController } from './controllers/franchisee-auth.controller';
import { CourseInstructorAdminAuthController } from './controllers/admin-auth.controller';
import { CiAgreementFullySignedListener } from './application/listeners/ci-agreement-fully-signed.listener';
import { FranchiseNetworkModule } from '@franchise-network/franchise-network.module';
import { PartnerIdentityModule } from '@partner-identity/partner-identity.module';
import { ContractingModule } from '@contracting/contracting.module';
import { CITrainingModule } from '@ci-training/ci-training.module';

@Module({
  imports: [
    forwardRef(() => FranchiseNetworkModule),
    forwardRef(() => PartnerIdentityModule),
    forwardRef(() => ContractingModule),
    forwardRef(() => CITrainingModule),
  ],
  controllers: [
    CourseInstructorFranchiseeAuthController,
    CourseInstructorAdminAuthController,
  ],
  providers: [
    CourseInstructorRepository,
    CIService,
    CourseInstructorReadFacade,
    CiAgreementFullySignedListener,
  ],
  exports: [CIService, CourseInstructorReadFacade, CourseInstructorRepository],
})
export class CourseInstructorModule {}
