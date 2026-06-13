import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { FranchiseKitSelection } from "../persistence/franchise-kit-selection.model";

@Injectable()
export class FranchiseKitSelectionRepository extends BaseRepository<
  FranchiseKitSelection,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(FranchiseKitSelection, s);
  }

  async findByFranchiseId(
    franchiseId: string,
    t?: Transaction,
  ): Promise<FranchiseKitSelection[]> {
    return this.findAll({
      where: { franchiseId } as any,
      order: [["id", "ASC"]],
      ...(t ? { transaction: t } : {}),
    } as any);
  }

  async deleteByIds(ids: number[], t: Transaction): Promise<void> {
    if (!ids.length) return;
    await this.destroy({ id: { [Op.in]: ids } } as any, { transaction: t });
  }

  async deleteByFranchiseKitItemId(
    franchiseKitItemId: number,
    t: Transaction,
  ): Promise<void> {
    await this.destroy({ franchiseKitItemId } as any, { transaction: t });
  }

  async bulkCreateSelections(
    rows: Record<string, unknown>[],
    t: Transaction,
  ): Promise<void> {
    await FranchiseKitSelection.bulkCreate(rows as any, { transaction: t });
  }
}
