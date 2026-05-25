import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { Level } from "../persistence/level.model";

@Injectable()
export class LevelRepository extends BaseRepository<Level, number> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(Level, s);
  }

  async findIdsByStreamIds(streamIds: number[]): Promise<number[]> {
    if (!streamIds.length) return [];
    const rows = await this.findAll({
      where: { streamId: { [Op.in]: streamIds } } as any,
      attributes: ["id"],
    } as any);
    return rows.map((r) => r.id);
  }

  async findDuplicateDisplayOrder(
    streamId: number,
    displayOrder: number,
    excludeLevelId?: number,
  ): Promise<Level | null> {
    const where: Record<string, unknown> = { streamId, displayOrder };
    if (excludeLevelId != null) {
      (where as any).id = { [Op.ne]: excludeLevelId };
    }
    return this.findOne(where as any);
  }

  async findStreamIdsForProgram(programId: number): Promise<number[]> {
    const rows = await this.findAll({
      where: { programId } as any,
      attributes: ["streamId"],
    } as any);
    return [...new Set(rows.map((r) => r.streamId))];
  }

  async findByStreamProgramDisplayOrder(
    streamId: number,
    programId: number,
    displayOrder: number,
  ): Promise<Level | null> {
    return this.findOne({ streamId, programId, displayOrder } as any);
  }

  async findFirstByStreamId(streamId: number): Promise<Level | null> {
    return this.findOne({ streamId } as any);
  }

  async findNextAfterDisplayOrder(
    streamId: number,
    afterDisplayOrder: number,
  ): Promise<Level | null> {
    return this.findOne(
      {
        streamId,
        displayOrder: { [Op.gt]: afterDisplayOrder },
      } as any,
      { order: [["displayOrder", "ASC"]] } as any,
    );
  }

  async countByStreamId(streamId: number): Promise<number> {
    const n = await Level.count({ where: { streamId } } as any);
    return n as unknown as number;
  }

  findByCiTrainingLevelId(ciTrainingLevelId: number) {
    return this.findAll({ where: { ciTrainingLevelId } } as any);
  }

  async updateCiTrainingLevelMapping(
    levelIds: number[],
    ciTrainingLevelId: number | null,
  ) {
    if (!levelIds.length) return;
    await this.update(
      { id: { [Op.in]: levelIds } } as any,
      { ciTrainingLevelId } as any,
    );
  }

  findByIds(ids: number[]) {
    if (!ids.length) return Promise.resolve([]);
    return this.findAll({ where: { id: { [Op.in]: ids } } } as any);
  }

  async findIdsByProgramId(programId: number): Promise<number[]> {
    const rows = await this.findAll({
      where: { programId } as any,
      attributes: ["id"],
    } as any);
    return rows.map((r) => r.id);
  }
}
