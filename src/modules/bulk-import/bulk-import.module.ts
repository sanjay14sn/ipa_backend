import { Module, forwardRef } from "@nestjs/common";
import { AcademicCatalogModule } from "@academic-catalog/academic-catalog.module";
import { FranchiseNetworkModule } from "@franchise-network/franchise-network.module";
import { PartnerIdentityModule } from "@partner-identity/partner-identity.module";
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

@Module({
  imports: [
    forwardRef(() => AcademicCatalogModule),
    forwardRef(() => FranchiseNetworkModule),
    forwardRef(() => PartnerIdentityModule),
    forwardRef(
      () =>
        require("../course-instructor/course-instructor.module").CourseInstructorModule,
    ),
  ],
  providers: [
    CsvParserService,
    LookupResolverService,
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
