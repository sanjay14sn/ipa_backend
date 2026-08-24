import { Inject, Injectable } from "@nestjs/common";
import { Transaction } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { StudentPracticePaperUnlock } from "../persistence/student-practice-paper-unlock.model";

@Injectable()
export class StudentPracticePaperUnlockRepository extends BaseRepository<
  StudentPracticePaperUnlock,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: any) {
    super(StudentPracticePaperUnlock, sequelize);
  }

  async listByStudentId(studentId: number): Promise<StudentPracticePaperUnlock[]> {
    return this.findAll({
      where: { studentId },
      order: [["unlockedAt", "ASC"]],
    });
  }

  async listByStudentAndMapping(
    studentId: number,
    mappingId: number,
    transaction?: Transaction,
  ): Promise<StudentPracticePaperUnlock[]> {
    return this.findAll({
      where: { studentId, mappingId },
      order: [["unlockedAt", "ASC"]],
      ...this.getTransactionOptions(transaction),
    });
  }

  async createUnlock(
    values: Partial<StudentPracticePaperUnlock>,
    transaction?: Transaction,
  ): Promise<StudentPracticePaperUnlock> {
    return this.create(values, this.getTransactionOptions(transaction));
  }

  async findUnlock(
    studentId: number,
    mappingId: number,
    questionPaperId: string,
  ): Promise<StudentPracticePaperUnlock | null> {
    return this.findOne({ studentId, mappingId, questionPaperId });
  }
}
