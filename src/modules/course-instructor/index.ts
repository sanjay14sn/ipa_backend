/**
 * The course-instructor context's PUBLIC surface.
 *
 * Other modules import from here — never from this module's domain/,
 * application/, infrastructure/ or controllers/. Enforced by
 * .dependency-cruiser.cjs (`no-cross-module-internals`) via
 * test/architecture.spec.ts.
 *
 * Cross-module READ ports are declared in a sibling `index-contracts.ts` when
 * this context gains one — that file stays import-free so an implementation can
 * satisfy it without pulling in this module's composition root (which is what
 * removes the need for forwardRef).
 */
export { CourseInstructorModule } from './course-instructor.module';
export { CourseInstructorReadFacade } from './application/services/course-instructor-read.facade';
