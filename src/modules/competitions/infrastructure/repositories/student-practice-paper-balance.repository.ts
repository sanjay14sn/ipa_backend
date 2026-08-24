import { Inject, Injectable } from "@nestjs/common";
import { Transaction } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { StudentPracticePaperBalance } from "../persistence/student-practice-paper-balance.model";

@Injectable()
export class StudentPracticePaperBalanceRepository extends BaseRepository<
  StudentPracticePaperBalance,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: any) {
    super(StudentPracticePaperBalance, sequelize);
  }

  async findByStudentId(
    studentId: number,
    transaction?: Transaction,
  ): Promise<StudentPracticePaperBalance | null> {
    return this.findOne({ studentId }, this.getTransactionOptions(transaction));
  }

  async getOrCreateForStudent(
    studentId: number,
    transaction?: Transaction,
  ): Promise<StudentPracticePaperBalance> {
    const existing = await this.findByStudentId(studentId, transaction);
    if (existing) return existing;
    return this.create({ studentId, remainingCredits: 0 }, this.getTransactionOptions(transaction));
  }

  async addCredits(
    studentId: number,
    credits: number,
    transaction?: Transaction,
  ): Promise<StudentPracticePaperBalance> {
    const balance = await this.getOrCreateForStudent(studentId, transaction);
    balance.remainingCredits += credits;
    await balance.save(this.getTransactionOptions(transaction));
    return balance;
  }

  async consumeCredit(
    studentId: number,
    transaction?: Transaction,
  ): Promise<StudentPracticePaperBalance> {
    const balance = await this.getOrCreateForStudent(studentId, transaction);
    if (balance.remainingCredits <= 0) {
      throw new Error("INSUFFICIENT_CREDITS");
    }
    balance.remainingCredits -= 1;
    await balance.save(this.getTransactionOptions(transaction));
    return balance;
  }
}
