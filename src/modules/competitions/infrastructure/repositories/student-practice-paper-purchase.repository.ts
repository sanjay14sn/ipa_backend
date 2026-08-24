import { Inject, Injectable } from "@nestjs/common";
import { Transaction } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { StudentPracticePaperPurchase } from "../persistence/student-practice-paper-purchase.model";

@Injectable()
export class StudentPracticePaperPurchaseRepository extends BaseRepository<
  StudentPracticePaperPurchase,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: any) {
    super(StudentPracticePaperPurchase, sequelize);
  }

  async createPurchase(
    values: Partial<StudentPracticePaperPurchase>,
    transaction?: Transaction,
  ): Promise<StudentPracticePaperPurchase> {
    return this.create(values, this.getTransactionOptions(transaction));
  }

  async findByRazorpayOrderId(
    razorpayOrderId: string,
    transaction?: Transaction,
  ): Promise<StudentPracticePaperPurchase | null> {
    return this.findOne({ razorpayOrderId }, this.getTransactionOptions(transaction));
  }

  async listByStudentId(studentId: number): Promise<StudentPracticePaperPurchase[]> {
    return this.findAll({
      where: { studentId },
      order: [["createdAt", "DESC"]],
    });
  }
}
