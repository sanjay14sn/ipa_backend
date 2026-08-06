import { Module } from "@nestjs/common";
import { StudentRepository } from "@students/infrastructure/repositories/student.repository";
import { ProgramRepository } from "./infrastructure/repositories/program.repository";
import { StreamRepository } from "./infrastructure/repositories/stream.repository";
import { LevelRepository } from "./infrastructure/repositories/level.repository";
import { StreamTransitionRepository } from "./infrastructure/repositories/stream-transition.repository";
import { ProgramService } from "./application/services/program.service";
import { StreamService } from "./application/services/stream.service";
import { LevelService } from "./application/services/level.service";
import { GetLevelSummaryService } from "./application/services/get-level-summary.service";
import { GetProgramSummaryService } from "./application/services/get-program-summary.service";
import { CITrainingLevelService } from "./application/services/ci-training-level.service";
import { AcademicCatalogReadFacade } from "./application/services/academic-catalog-read.facade";
import { AcademicCatalogPublicController } from "./controllers/public.controller";
import { AcademicCatalogAdminAuthController } from "./controllers/admin-auth.controller";
import { AcademicCatalogBothAuthController } from "./controllers/both-auth.controller";
import { CITrainingLevelRepository } from "./infrastructure/repositories/ci-training-level.repository";
import { ProgramAgreementTemplateRepository } from "./infrastructure/repositories/program-agreement-template.repository";
import { ProgramAgreementTemplateService } from "./application/services/program-agreement-template.service";
import { ProgramAgreementTemplateReadFacade } from "./application/services/program-agreement-template-read.facade";

@Module({
  imports: [],
  controllers: [
    AcademicCatalogPublicController,
    AcademicCatalogAdminAuthController,
    AcademicCatalogBothAuthController,
  ],
  providers: [
    // LevelService.deleteLevel checks for orphaned students. Provided directly
    // (ctor needs only the global SEQUELIZE token) instead of importing
    // StudentsModule, which formed the academic-catalog <-> students cycle.
    StudentRepository,
    ProgramRepository,
    StreamRepository,
    LevelRepository,
    StreamTransitionRepository,
    CITrainingLevelRepository,
    ProgramAgreementTemplateRepository,
    ProgramService,
    ProgramAgreementTemplateService,
    ProgramAgreementTemplateReadFacade,
    StreamService,
    LevelService,
    CITrainingLevelService,
    AcademicCatalogReadFacade,
    GetLevelSummaryService,
    GetProgramSummaryService,
  ],
  exports: [
    ProgramService,
    StreamService,
    LevelService,
    CITrainingLevelService,
    AcademicCatalogReadFacade,
    GetLevelSummaryService,
    GetProgramSummaryService,
    ProgramRepository,
    StreamRepository,
    LevelRepository,
    StreamTransitionRepository,
    CITrainingLevelRepository,
    ProgramAgreementTemplateRepository,
    ProgramAgreementTemplateService,
    ProgramAgreementTemplateReadFacade,
  ],
})
export class AcademicCatalogModule {}
