import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { FranchiseProgramKit } from "../persistence/franchise-program-kit.model";

@Injectable()
export class FranchiseProgramKitRepository extends BaseRepository<
  FranchiseProgramKit,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(FranchiseProgramKit, s);
  }

  async findByFranchiseId(franchiseId: string): Promise<FranchiseProgramKit[]> {
    return this.findAll({ where: { franchiseId } as any } as any);
  }

  async findFranchiseSelections(
    franchiseId: string,
    programKitIds: number[],
    agreementId: number | null,
    t?: Transaction,
  ): Promise<FranchiseProgramKit[]> {
    if (!programKitIds.length) return [];
    return this.findAll({
      where: {
        franchiseId,
        agreementId,
        programKitId: { [Op.in]: programKitIds },
      } as any,
      ...(t ? { transaction: t } : {}),
    } as any);
  }

  /**
   * Effective program-kit selection for an order/preview.
   *
   * When the agreement has its OWN explicit selection, those rows win and the
   * seeded franchise-wide default (`agreementId: null`) is ignored entirely —
   * so items deselected from the agreement do not reappear. Only when the
   * agreement was never configured (no agreement rows, or no agreement at all)
   * do we fall back to the seeded default set.
   */
  async findEffectiveSelections(
    franchiseId: string,
    programKitIds: number[],
    agreementId: number | null,
    t?: Transaction,
  ): Promise<FranchiseProgramKit[]> {
    if (!programKitIds.length) return [];
    if (agreementId != null) {
      const agreementRows = await this.findFranchiseSelections(
        franchiseId,
        programKitIds,
        agreementId,
        t,
      );
      if (agreementRows.length > 0) return agreementRows;
    }
    return this.findFranchiseSelections(franchiseId, programKitIds, null, t);
  }

  async findByFranchiseAndAgreement(
    franchiseId: string,
    agreementId: number,
    t?: Transaction,
  ): Promise<FranchiseProgramKit[]> {
    return this.findAll({
      where: { franchiseId, agreementId } as any,
      ...(t ? { transaction: t } : {}),
    } as any);
  }

  async findByFranchiseAndProgramKitIds(
    franchiseId: string,
    programKitIds: number[],
  ): Promise<FranchiseProgramKit[]> {
    if (!programKitIds.length) return [];
    return this.findAll({
      where: {
        franchiseId,
        programKitId: { [Op.in]: programKitIds },
      } as any,
      order: [["id", "ASC"]],
    } as any);
  }

  async deleteByIds(ids: number[], t: Transaction): Promise<void> {
    if (!ids.length) return;
    await this.destroy({ id: { [Op.in]: ids } } as any, { transaction: t });
  }

  async deleteByProgramKitId(
    programKitId: number,
    t: Transaction,
  ): Promise<void> {
    await this.destroy({ programKitId } as any, { transaction: t });
  }

  async deleteByProgramKitIds(
    programKitIds: number[],
    options?: { transaction?: Transaction },
  ): Promise<void> {
    if (!programKitIds.length) return;
    await this.destroy(
      { programKitId: { [Op.in]: programKitIds } } as any,
      options,
    );
  }

  async bulkCreateSelections(
    rows: Record<string, unknown>[],
    t: Transaction,
  ): Promise<void> {
    await FranchiseProgramKit.bulkCreate(rows as any, { transaction: t });
  }
}
