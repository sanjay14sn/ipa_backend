import { Inject, Injectable } from "@nestjs/common";
import { Transaction } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import {
  PracticePaperAttemptStatus,
  StudentPracticePaperAttempt,
} from "../persistence/student-practice-paper-attempt.model";

@Injectable()
export class StudentPracticePaperAttemptRepository extends BaseRepository<
  StudentPracticePaperAttempt,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: any) {
    super(StudentPracticePaperAttempt, sequelize);
  }

  async createAttempt(
    values: Partial<StudentPracticePaperAttempt>,
    transaction?: Transaction,
  ): Promise<StudentPracticePaperAttempt> {
    return this.create(values, this.getTransactionOptions(transaction));
  }

  async findByIdForStudent(
    attemptId: number,
    studentId: number,
    transaction?: Transaction,
  ): Promise<StudentPracticePaperAttempt | null> {
    return this.findOne({ id: attemptId, studentId }, this.getTransactionOptions(transaction));
  }

  async findInProgressForPaper(
    studentId: number,
    mappingId: number,
    questionPaperId: string,
  ): Promise<StudentPracticePaperAttempt | null> {
    return this.findOne({
      studentId,
      mappingId,
      questionPaperId,
      status: "IN_PROGRESS" as PracticePaperAttemptStatus,
    });
  }

  async listByStudent(
    studentId: number,
    filters?: { mappingId?: number; questionPaperId?: string; status?: PracticePaperAttemptStatus },
  ): Promise<StudentPracticePaperAttempt[]> {
    const where: Record<string, unknown> = { studentId };
    if (filters?.mappingId != null) where.mappingId = filters.mappingId;
    if (filters?.questionPaperId != null) where.questionPaperId = filters.questionPaperId;
    if (filters?.status != null) where.status = filters.status;
    return this.findAll({
      where,
      order: [["startedAt", "DESC"]],
    });
  }
}
