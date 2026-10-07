import { Inject, Injectable } from "@nestjs/common";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { StudentFeePayment } from "../persistence/student-fee-payment.model";

@Injectable()
export class StudentFeePaymentRepository extends BaseRepository<
  StudentFeePayment,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: unknown) {
    super(StudentFeePayment, sequelize as never);
  }

  findByStudentId(studentId: number) {
    return this.findAll({
      where: { studentId } as never,
      order: [
        ["installmentSequence", "ASC"],
        ["paidAt", "ASC"],
      ],
    });
  }

  findByStudentAndSequence(studentId: number, installmentSequence: number) {
    return this.findOne({ studentId, installmentSequence } as never);
  }
}
