import { Inject, Injectable } from "@nestjs/common";
import { Transaction } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { StudentPracticePaperAttemptSection } from "../persistence/student-practice-paper-attempt-section.model";

@Injectable()
export class StudentPracticePaperAttemptSectionRepository extends BaseRepository<
  StudentPracticePaperAttemptSection,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: any) {
    super(StudentPracticePaperAttemptSection, sequelize);
  }

  async createSection(
    values: Partial<StudentPracticePaperAttemptSection>,
    transaction?: Transaction,
  ): Promise<StudentPracticePaperAttemptSection> {
    return this.create(values, this.getTransactionOptions(transaction));
  }

  async listByAttemptId(
    attemptId: number,
    transaction?: Transaction,
  ): Promise<StudentPracticePaperAttemptSection[]> {
    return this.findAll({
      where: { attemptId },
      order: [["submittedAt", "ASC"]],
      ...this.getTransactionOptions(transaction),
    });
  }

  async findByAttemptAndSection(
    attemptId: number,
    sectionId: string,
    transaction?: Transaction,
  ): Promise<StudentPracticePaperAttemptSection | null> {
    return this.findOne({ attemptId, sectionId }, this.getTransactionOptions(transaction));
  }
}
