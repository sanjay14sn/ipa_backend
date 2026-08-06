import { Module } from "@nestjs/common";
import { CourseInstructorRepository } from "./infrastructure/repositories/course-instructor.repository";
import { CourseInstructorReadAdapter } from "./infrastructure/adapters/course-instructor-read.adapter";
import { CourseInstructorReadFacade } from "./application/services/course-instructor-read.facade";
import { COURSE_INSTRUCTOR_READER } from "./index-contracts";

/**
 * Read-only surface of the course-instructor context.
 *
 * `imports: []` — a leaf in the Nest graph, so any context may import it,
 * including ones course-instructor itself depends on. See
 * franchise-network-read.module.ts for the full rationale.
 */
@Module({
  imports: [],
  providers: [
    CourseInstructorRepository,
    CourseInstructorReadAdapter,
    { provide: COURSE_INSTRUCTOR_READER, useExisting: CourseInstructorReadAdapter },
    // Unusually, this facade is already repository-only, so it can live in the
    // leaf too. Most of the others inject services and cannot — which is why the
    // adapter above exists at all.
    CourseInstructorReadFacade,
  ],
  exports: [COURSE_INSTRUCTOR_READER, CourseInstructorReadFacade],
})
export class CourseInstructorReadModule {}
