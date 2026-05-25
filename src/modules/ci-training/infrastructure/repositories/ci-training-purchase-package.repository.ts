import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { CITrainingPurchasePackage } from "../persistence/ci-training-purchase-package.model";

@Injectable()
export class CITrainingPurchasePackageRepository extends BaseRepository<
  CITrainingPurchasePackage,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(CITrainingPurchasePackage, s);
  }

  findByPurchaseId(purchaseId: number) {
    return this.findAll({
      where: { purchaseId } as any,
      order: [["packageOrder", "ASC"]],
    } as any);
  }

  findByPurchaseIds(purchaseIds: number[]) {
    if (!purchaseIds.length) return Promise.resolve([]);
    return this.findAll({
      where: { purchaseId: { [Op.in]: purchaseIds } } as any,
      order: [
        ["purchaseId", "ASC"],
        ["packageOrder", "ASC"],
      ],
    } as any);
  }

  async bulkCreateRows(
    rows: Parameters<typeof CITrainingPurchasePackage.bulkCreate>[0],
  ) {
    return CITrainingPurchasePackage.bulkCreate(rows as any);
  }
}
