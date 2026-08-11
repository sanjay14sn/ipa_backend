import { Module } from "@nestjs/common";
import { CourseInstructorRepository } from "./infrastructure/repositories/course-instructor.repository";
import { CourseInstructorFranchiseRepository } from "./infrastructure/repositories/course-instructor-franchise.repository";
import { CourseInstructorReadAdapter } from "./infrastructure/adapters/course-instructor-read.adapter";
import { CourseInstructorReadFacade } from "./application/services/course-instructor-read.facade";
import { CISignatureService } from "./application/services/ci-signature.service";
import {
  COURSE_INSTRUCTOR_READER,
  COURSE_INSTRUCTOR_SIGNATURE,
} from "./index-contracts";

/**
 * The course-instructor context's dependency-free port surface: the reads, plus
 * one narrow signature write (see index-contracts for why it belongs here).
 *
 * `imports: []` — a leaf in the Nest graph, so any context may import it,
 * including ones course-instructor itself depends on. See
 * franchise-network-read.module.ts for the full rationale.
 */
@Module({
  imports: [],
  providers: [
    CourseInstructorRepository,
    CourseInstructorFranchiseRepository,
    CourseInstructorReadAdapter,
    { provide: COURSE_INSTRUCTOR_READER, useExisting: CourseInstructorReadAdapter },
    // Unusually, this facade is already repository-only, so it can live in the
    // leaf too. Most of the others inject services and cannot — which is why the
    // adapter above exists at all.
    CourseInstructorReadFacade,
    // Repository-only, so it satisfies the leaf constraint. See index-contracts.
    CISignatureService,
    { provide: COURSE_INSTRUCTOR_SIGNATURE, useExisting: CISignatureService },
  ],
  exports: [
    COURSE_INSTRUCTOR_READER,
    COURSE_INSTRUCTOR_SIGNATURE,
    CourseInstructorReadFacade,
  ],
})
export class CourseInstructorReadModule {}
