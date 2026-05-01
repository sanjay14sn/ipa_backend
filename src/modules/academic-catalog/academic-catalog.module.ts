import { Module } from '@nestjs/common';
import { StudentsModule } from '../../contexts/students/students.module';
import { ProgramRepository } from './infrastructure/repositories/program.repository';
import { StreamRepository } from './infrastructure/repositories/stream.repository';
import { LevelRepository } from './infrastructure/repositories/level.repository';
import { StreamTransitionRepository } from './infrastructure/repositories/stream-transition.repository';
import { ProgramService } from './application/services/program.service';
import { StreamService } from './application/services/stream.service';
import { LevelService } from './application/services/level.service';
import { GetLevelSummaryService } from './application/services/get-level-summary.service';
import { GetProgramSummaryService } from './application/services/get-program-summary.service';
import { CITrainingLevelService } from './application/services/ci-training-level.service';
import { CITrainingPackageService } from './application/services/ci-training-package.service';
import { AcademicCatalogReadFacade } from './application/services/academic-catalog-read.facade';
import { AcademicCatalogPublicController } from './controllers/public.controller';
import { AcademicCatalogAdminAuthController } from './controllers/admin-auth.controller';
import { AcademicCatalogBothAuthController } from './controllers/both-auth.controller';
import { CITrainingLevelRepository } from './infrastructure/repositories/ci-training-level.repository';
import { CITrainingPackageRepository } from './infrastructure/repositories/ci-training-package.repository';
import { CITrainingPackageLevelRepository } from './infrastructure/repositories/ci-training-package-level.repository';

@Module({
  imports: [StudentsModule],
  controllers: [
    AcademicCatalogPublicController,
    AcademicCatalogAdminAuthController,
    AcademicCatalogBothAuthController,
  ],
  providers: [
    ProgramRepository,
    StreamRepository,
    LevelRepository,
    StreamTransitionRepository,
    CITrainingLevelRepository,
    CITrainingPackageRepository,
    CITrainingPackageLevelRepository,
    ProgramService,
    StreamService,
    LevelService,
    CITrainingLevelService,
    CITrainingPackageService,
    AcademicCatalogReadFacade,
    GetLevelSummaryService,
    GetProgramSummaryService,
  ],
  exports: [
    ProgramService,
    StreamService,
    LevelService,
    CITrainingLevelService,
    CITrainingPackageService,
    AcademicCatalogReadFacade,
    GetLevelSummaryService,
    GetProgramSummaryService,
    ProgramRepository,
    StreamRepository,
    LevelRepository,
    StreamTransitionRepository,
    CITrainingLevelRepository,
    CITrainingPackageRepository,
    CITrainingPackageLevelRepository,
  ],
})
export class AcademicCatalogModule {}
