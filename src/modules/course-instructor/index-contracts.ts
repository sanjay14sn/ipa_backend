/**
 * The course-instructor context's cross-module READ contract.
 *
 * IMPORT-FREE by rule (`index-contracts-is-leaf`, severity error) — that is what
 * lets CourseInstructorReadModule declare `imports: []` and be importable from
 * any direction without forming a cycle.
 *
 * Read-only and narrow: the three methods other contexts actually call.
 *
 * NOT covered here, deliberately: partner-identity writes to `password` and
 * `credentialsIssuedAt` on this context's rows (course-instructor-auth.service,
 * issue-course-instructor-credentials.listener). Those are writes into another
 * context's table — a real ownership question, not something a read port should
 * paper over — so they still take CourseInstructorRepository directly.
 */

export const COURSE_INSTRUCTOR_READER = Symbol('COURSE_INSTRUCTOR_READER');

/** The instructor fields other contexts consume. Credentials are excluded. */
export interface CourseInstructorView {
  id: number;
  instructorCode: string;
  franchiseId: string;
  programId: number;
  name: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  address: string | null;
  dob: string;
  isActive: boolean;
}

/** Franchisee-dashboard counters owned by this context. */
export interface CourseInstructorCounts {
  ciTotal: number;
  ciPending: number;
}

export interface CourseInstructorReader {
  findById(id: number): Promise<CourseInstructorView | null>;
  findByIds(ids: number[]): Promise<CourseInstructorView[]>;
  findByEmail(email: string): Promise<CourseInstructorView | null>;
  getCounts(franchiseId: string): Promise<CourseInstructorCounts>;
}
