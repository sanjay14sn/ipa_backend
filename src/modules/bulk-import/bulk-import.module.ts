import { Module } from "@nestjs/common";
import { ProgramRepository } from "@academic-catalog/infrastructure/repositories/program.repository";
import { LevelRepository } from "@academic-catalog/infrastructure/repositories/level.repository";
import { StreamRepository } from "@academic-catalog/infrastructure/repositories/stream.repository";
import { FranchiseRepository } from "@franchise-network/infrastructure/repositories/franchise.repository";
import { FranchiseeRepository } from "@partner-identity/infrastructure/repositories/franchisee.repository";
import { CourseInstructorRepository } from "@course-instructor/infrastructure/repositories/course-instructor.repository";
import { CITrainingLevelRepository } from "@academic-catalog/infrastructure/repositories/ci-training-level.repository";
import { CsvParserService } from "./application/services/csv-parser.service";
import {
  LookupResolverService,
  PROGRAM_LOOKUP_PORT,
  LEVEL_LOOKUP_PORT,
  STREAM_LOOKUP_PORT,
  FRANCHISE_LOOKUP_PORT,
  FRANCHISEE_LOOKUP_PORT,
  COURSE_INSTRUCTOR_LOOKUP_PORT,
  CI_TRAINING_LEVEL_LOOKUP_PORT,
} from "./application/services/lookup-resolver.service";

/**
 * CSV lookup resolution. A LEAF: `imports: []`.
 *
 * This module used to import four sibling modules (three behind `forwardRef`,
 * one behind a lazy `require`) for one reason only — `useExisting` needs the
 * repository classes to already be providers in scope. That single line of
 * plumbing put bulk-import inside the module cycle with academic-catalog,
 * course-instructor, franchise-network and partner-identity.
 *
 * Providing the seven repositories directly removes all four edges. It is safe
 * because every repository constructor takes only the global `SEQUELIZE` token
 * (DatabaseModule is @Global), and repositories are stateless wrappers over the
 * one shared Sequelize instance — a second instance is behaviour-neutral. Same
 * rationale as franchise-network-read.module.ts.
 *
 * LookupResolverService injects only its own seven port Symbols, so nothing
 * else here ever needed those modules.
 */
@Module({
  imports: [],
  providers: [
    CsvParserService,
    LookupResolverService,
    ProgramRepository,
    LevelRepository,
    StreamRepository,
    FranchiseRepository,
    FranchiseeRepository,
    CourseInstructorRepository,
    CITrainingLevelRepository,
    { provide: PROGRAM_LOOKUP_PORT, useExisting: ProgramRepository },
    { provide: LEVEL_LOOKUP_PORT, useExisting: LevelRepository },
    { provide: STREAM_LOOKUP_PORT, useExisting: StreamRepository },
    { provide: FRANCHISE_LOOKUP_PORT, useExisting: FranchiseRepository },
    { provide: FRANCHISEE_LOOKUP_PORT, useExisting: FranchiseeRepository },
    {
      provide: COURSE_INSTRUCTOR_LOOKUP_PORT,
      useExisting: CourseInstructorRepository,
    },
    {
      provide: CI_TRAINING_LEVEL_LOOKUP_PORT,
      useExisting: CITrainingLevelRepository,
    },
  ],
  exports: [CsvParserService, LookupResolverService],
})
export class BulkImportModule {}
