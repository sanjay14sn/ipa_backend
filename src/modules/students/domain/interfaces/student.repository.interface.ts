import { IdCardStatus } from '../entities/student.entity';

export interface IStudentRepository {
  findById(id: number): Promise<unknown | null>;
  findByIdForFranchise(id: number, franchiseId: string): Promise<unknown | null>;
  create(input: Record<string, unknown>): Promise<unknown>;
  updateLevel(studentId: number, levelId: number, updatedBy: number): Promise<void>;
  updateIdStatus(studentId: number, status: IdCardStatus, issuedAt: string | null): Promise<void>;
  listByIdStatus(status: IdCardStatus, query: Record<string, unknown>): Promise<unknown>;
}
