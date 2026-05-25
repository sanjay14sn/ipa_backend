import { Module } from '@nestjs/common';
import { AcademicCatalogModule } from '@academic-catalog/academic-catalog.module';
import { CourseInstructorModule } from '@course-instructor/course-instructor.module';
import { CITrainingModule } from '@ci-training/ci-training.module';
import { ContractingModule } from '@contracting/contracting.module';
import { FranchiseNetworkModule } from '@franchise-network/franchise-network.module';
import { PartnerIdentityModule } from '@partner-identity/partner-identity.module';
import { AdminCISetupController } from './api/controllers/admin-ci-setup.controller';
import { AdminCISetupService } from './application/services/admin-ci-setup.service';

@Module({
  imports: [
    AcademicCatalogModule,
    CourseInstructorModule,
    CITrainingModule,
    ContractingModule,
    FranchiseNetworkModule,
    PartnerIdentityModule,
  ],
  controllers: [AdminCISetupController],
  providers: [AdminCISetupService],
})
export class AdminCISetupModule {}
