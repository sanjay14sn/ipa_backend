import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { CITrainingReceivable } from "../persistence/ci-training-installment.model";

@Injectable()
export class CITrainingReceivableRepository extends BaseRepository<
  CITrainingReceivable,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(CITrainingReceivable, s);
  }

  findByInstructor(instructorId: number) {
    return this.findAll({
      where: { instructorId } as any,
      order: [["receivableOrder", "ASC"]],
    } as any);
  }

  findPendingByInstructor(instructorId: number) {
    return this.findAll({
      where: { instructorId, status: "pending" } as any,
      order: [["receivableOrder", "ASC"]],
    } as any);
  }

  findByIdForUpdate(id: number, t: Transaction) {
    return this.findById(id, { lock: Transaction.LOCK.UPDATE, transaction: t });
  }

  findByInstructorAndStatus(instructorId: number, statuses: string[]) {
    return this.findAll({
      where: {
        instructorId,
        status: { [Op.in]: statuses },
      } as any,
      order: [["receivableOrder", "ASC"]],
    } as any);
  }
}

// Re-export legacy name so existing imports compile during migration
export { CITrainingReceivableRepository as CITrainingInstallmentRepository };
