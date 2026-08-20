/**
 * The students context's cross-module port surface.
 *
 * IMPORT-FREE by rule (`index-contracts-is-leaf`, severity error) — that is
 * what lets StudentsReadModule keep `imports: []` and stay importable from any
 * direction without forming a cycle.
 *
 * One READ lives here: the franchise student count, which franchise-network's
 * hard-delete guard needs (a franchise with students must never be deleted —
 * the students FK would CASCADE). Served by StudentsReadFacade, which is
 * repository-only and already lives in the leaf.
 */

export const STUDENTS_READER = Symbol('STUDENTS_READER');

export interface StudentsReader {
  /** All students of the franchise, any status. */
  countStudentsForFranchise(franchiseId: string): Promise<number>;
}
