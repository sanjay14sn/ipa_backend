import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { CITrainingLevel } from "../persistence/ci-training-level.model";

@Injectable()
export class CITrainingLevelRepository extends BaseRepository<
  CITrainingLevel,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(CITrainingLevel, s);
  }

  async exists(id: number): Promise<boolean> {
    return (await this.findById(id)) != null;
  }

  async findDuplicateCode(
    programId: number,
    code: string,
    excludeId?: number,
  ): Promise<CITrainingLevel | null> {
    const where: Record<string, unknown> = { programId, code };
    if (excludeId != null) {
      (where as any).id = { [Op.ne]: excludeId };
    }
    return this.findOne(where as any);
  }

  async findDuplicateDisplayOrder(
    programId: number,
    displayOrder: number,
    excludeId?: number,
  ): Promise<CITrainingLevel | null> {
    const where: Record<string, unknown> = { programId, displayOrder };
    if (excludeId != null) {
      (where as any).id = { [Op.ne]: excludeId };
    }
    return this.findOne(where as any);
  }

  /**
   * Bulk-import lookup: given (programId, code) pairs, return matching
   * training levels. One IN-query per dimension, filter cross-product down
   * to the requested pairs.
   */
  async findByProgramIdsAndCodes(
    items: Array<{ programId: number; code: string }>,
  ): Promise<
    Array<{ id: number; programId: number; code: string; name: string }>
  > {
    if (!items.length) return [];
    const programIds = Array.from(new Set(items.map((i) => i.programId)));
    const codes = Array.from(new Set(items.map((i) => i.code)));
    const rows = await this.findAll({
      where: {
        programId: { [Op.in]: programIds },
        code: { [Op.in]: codes },
      } as any,
      attributes: ["id", "programId", "code", "name"],
    } as any);
    const wanted = new Set(items.map((i) => `${i.programId}|${i.code}`));
    return rows
      .filter((r) => wanted.has(`${r.programId}|${r.code}`))
      .map((r) => ({
        id: r.id,
        programId: r.programId,
        code: r.code,
        name: r.name,
      }));
  }
}
