import { Inject, Injectable } from "@nestjs/common";
import { Op, Transaction } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { PracticePaperPricingPlan } from "../persistence/practice-paper-pricing-plan.model";

@Injectable()
export class PracticePaperPricingPlanRepository extends BaseRepository<
  PracticePaperPricingPlan,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: any) {
    super(PracticePaperPricingPlan, sequelize);
  }

  async listAllOrdered(): Promise<PracticePaperPricingPlan[]> {
    return this.findAll({ order: [["displayOrder", "ASC"], ["id", "ASC"]] });
  }

  async listActive(now = new Date()): Promise<PracticePaperPricingPlan[]> {
    return this.findAll({
      where: {
        isActive: true,
        [Op.and]: [
          { [Op.or]: [{ startsAt: null }, { startsAt: { [Op.lte]: now } }] },
          { [Op.or]: [{ endsAt: null }, { endsAt: { [Op.gte]: now } }] },
        ],
      },
      order: [["displayOrder", "ASC"], ["id", "ASC"]],
    });
  }

  async createPlan(
    values: Partial<PracticePaperPricingPlan>,
    transaction?: Transaction,
  ): Promise<PracticePaperPricingPlan> {
    return this.create(values, this.getTransactionOptions(transaction));
  }

  async updatePlanById(
    id: number,
    values: Partial<PracticePaperPricingPlan>,
    transaction?: Transaction,
  ): Promise<[number]> {
    return this.update({ id }, values, this.getTransactionOptions(transaction));
  }

  async deletePlanById(id: number, transaction?: Transaction): Promise<number> {
    return this.destroy({ id }, this.getTransactionOptions(transaction));
  }
}
