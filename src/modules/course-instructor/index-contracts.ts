/**
 * The course-instructor context's cross-module READ contract.
 *
 * IMPORT-FREE by rule (`index-contracts-is-leaf`, severity error) — that is what
 * lets CourseInstructorReadModule declare `imports: []` and be importable from
 * any direction without forming a cycle.
 *
 * Read-only and narrow: the three methods other contexts actually call.
 *
 * One narrow WRITE port lives here too — signature capture. The rule that makes
 * a leaf work is not "reads only", it is "the provider needs nothing but global
 * tokens", and the signature service needs only this context's repository. It is
 * here because agreement signing (in contracting) must stamp the instructor's
 * signature, and dragging the whole CourseInstructorModule in for that was the
 * last thing keeping contracting and course-instructor mutually imported.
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

  // ── multi-franchise membership (course_instructor_franchises) ────────────
  // `franchiseId` on the view above stays the HANDLER franchise; these answer
  // "which franchises is the CI attached to" (handler included).
  isAttachedToFranchise(
    instructorId: number,
    franchiseId: string,
  ): Promise<boolean>;
  listActiveFranchiseIdsForInstructor(instructorId: number): Promise<string[]>;
  listActiveInstructorIdsForFranchise(franchiseId: string): Promise<number[]>;
  /**
   * ALL membership rows for the franchise — ACTIVE and REMOVED. The rows are
   * tenure history behind an ON DELETE RESTRICT FK, so franchise-network's
   * hard-delete guard blocks while any exist.
   */
  countMembershipRowsForFranchise(franchiseId: string): Promise<number>;
}

export const COURSE_INSTRUCTOR_SIGNATURE = Symbol('COURSE_INSTRUCTOR_SIGNATURE');

/** Signature capture for the agreement-signing flow. See the note above. */
export interface CourseInstructorSignaturePort {
  /**
   * Resolve the signature path to stamp on an agreement: the stored one when it
   * is still fetchable and no new upload was given, otherwise the upload (which
   * is persisted first). Throws SIGNATURE_REQUIRED when neither is available.
   */
  resolveOrCaptureSignature(
    instructorId: number,
    uploadedPath?: string,
  ): Promise<string>;
  replaceSignature(instructorId: number, uploadedPath: string): Promise<void>;
}
