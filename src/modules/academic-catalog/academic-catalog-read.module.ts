import { Module } from "@nestjs/common";
import { StudentRepository } from "@students/infrastructure/repositories/student.repository";
import { ProgramRepository } from "./infrastructure/repositories/program.repository";
import { StreamRepository } from "./infrastructure/repositories/stream.repository";
import { LevelRepository } from "./infrastructure/repositories/level.repository";
import { StreamTransitionRepository } from "./infrastructure/repositories/stream-transition.repository";
import { CITrainingLevelRepository } from "./infrastructure/repositories/ci-training-level.repository";
import { ProgramAgreementTemplateRepository } from "./infrastructure/repositories/program-agreement-template.repository";
import { ProgramService } from "./application/services/program.service";
import { StreamService } from "./application/services/stream.service";
import { LevelService } from "./application/services/level.service";
import { ProgramAgreementTemplateService } from "./application/services/program-agreement-template.service";
import { AcademicCatalogReadFacade } from "./application/services/academic-catalog-read.facade";
import { ProgramAgreementTemplateReadFacade } from "./application/services/program-agreement-template-read.facade";

/**
 * Read-only surface of the academic catalog. A LEAF: `imports: []`.
 *
 * Five contexts read this catalog — ci-training, contracting, course-instructor,
 * franchise-network and students — and every one of them reached it by importing
 * the whole AcademicCatalogModule behind a `forwardRef`, which is what put the
 * catalog inside four separate module cycles.
 *
 * The entire transitive closure of both facades is repositories:
 * ProgramService takes one repo; StreamService four; LevelService four plus
 * StudentRepository (used only by `deleteLevel`'s referential-integrity check);
 * ProgramAgreementTemplateService one repo plus the global TransactionService.
 * Every repository constructor needs only the global SEQUELIZE token, so all of
 * it can be provided here without importing a single module.
 *
 * Writes stay behind AcademicCatalogModule. See
 * franchise-network-read.module.ts for the full rationale on why `imports: []`
 * is the mechanism rather than a detail.
 */
@Module({
  imports: [],
  providers: [
    ProgramRepository,
    StreamRepository,
    LevelRepository,
    StreamTransitionRepository,
    CITrainingLevelRepository,
    ProgramAgreementTemplateRepository,
    // LevelService.deleteLevel guards against orphaning students. Provided
    // directly rather than importing StudentsModule — same leaf trick.
    StudentRepository,
    ProgramService,
    StreamService,
    LevelService,
    ProgramAgreementTemplateService,
    AcademicCatalogReadFacade,
    ProgramAgreementTemplateReadFacade,
  ],
  exports: [AcademicCatalogReadFacade, ProgramAgreementTemplateReadFacade],
})
export class AcademicCatalogReadModule {}
