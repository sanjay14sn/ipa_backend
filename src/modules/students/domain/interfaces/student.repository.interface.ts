import {
  IdCardStatus,
  StudentLifecycleInvalidationReason,
} from "../entities/student.entity";

export interface IStudentRepository {
  findById(id: number): Promise<unknown | null>;
  findByIdForFranchise(
    id: number,
    franchiseId: string,
  ): Promise<unknown | null>;
  create(input: Record<string, unknown>): Promise<unknown>;
  updateLevel(
    studentId: number,
    levelId: number,
    updatedBy: number,
  ): Promise<void>;
  updateIdStatus(
    studentId: number,
    status: IdCardStatus,
    issuedAt: string | null,
    idRequestedAt?: Date | null,
  ): Promise<void>;
  listByIdStatus(
    status: IdCardStatus,
    query: Record<string, unknown>,
  ): Promise<unknown>;
  listByIdStatusesForAdmin(
    statuses: IdCardStatus[],
    query: Record<string, unknown>,
  ): Promise<unknown>;
  listIdCardSummariesForAdmin(query: Record<string, unknown>): Promise<unknown>;
  listLifecycleRowsForAdmin(query: Record<string, unknown>): Promise<unknown>;
  findLifecycleRowForFranchise(
    studentId: number,
    franchiseId: string,
  ): Promise<unknown | null>;
  findLifecycleInvalidationCandidates(): Promise<unknown[]>;
  markLifecycleInvalidated(
    studentIds: number[],
    input: {
      reason: StudentLifecycleInvalidationReason;
      managedBy: number | null;
    },
  ): Promise<void>;
  extendLifecycle(
    studentId: number,
    extendedUntil: string,
    adminId: number,
  ): Promise<void>;
  reactivateLifecycle(
    studentId: number,
    extendedUntil: string,
    adminId: number,
  ): Promise<void>;
  markCompleted(studentId: number, updatedBy: number): Promise<void>;
}
