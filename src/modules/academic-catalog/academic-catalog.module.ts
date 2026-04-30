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
import { AcademicCatalogPublicController } from './controllers/public.controller';
import { AcademicCatalogAdminAuthController } from './controllers/admin-auth.controller';
import { AcademicCatalogBothAuthController } from './controllers/both-auth.controller';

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
    ProgramService,
    StreamService,
    LevelService,
    GetLevelSummaryService,
    GetProgramSummaryService,
  ],
  exports: [
    ProgramService,
    StreamService,
    LevelService,
    GetLevelSummaryService,
    GetProgramSummaryService,
    ProgramRepository,
    StreamRepository,
    LevelRepository,
    StreamTransitionRepository,
  ],
})
export class AcademicCatalogModule {}
