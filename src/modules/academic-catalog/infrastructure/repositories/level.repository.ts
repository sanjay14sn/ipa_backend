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

  /**
   * Returns the level with the highest `displayOrder` in the given stream,
   * or null if the stream has no levels. Used by `getEligiblePreviousLevels`
   * to resolve "the last level of the source stream" for transition-based
   * previous-level candidates.
   */
  async findLastInStream(streamId: number): Promise<Level | null> {
    return this.findOne(
      { streamId } as any,
      { order: [["displayOrder", "DESC"]] } as any,
    );
  }

  /**
   * Returns all levels in a stream with `displayOrder < before`, ordered by
   * `displayOrder` DESC. Empty when the picked level is the first of its
   * stream. Used by chain-recompute and admin tools.
   */
  async findEarlierInStream(
    streamId: number,
    before: number,
  ): Promise<Level[]> {
    return this.findAll({
      where: { streamId, displayOrder: { [Op.lt]: before } } as any,
      order: [["displayOrder", "DESC"]],
    } as any);
  }

  /**
   * Inverse lookup — returns every level whose `nextLevelId` equals the
   * given id (i.e. every direct predecessor of the target level). Under the
   * denormalized model this single query replaces the previous combination
   * of `findEarlierInStream` + `findIncomingForTarget` + `findLastInStream`.
   * Both same-stream and cross-stream (transition source) predecessors come
   * back in one shot.
   */
  async findByPredecessors(nextLevelId: number): Promise<Level[]> {
    return this.findAll({
      where: { nextLevelId } as any,
      order: [["streamId", "ASC"], ["displayOrder", "ASC"]],
    } as any);
  }

  /**
   * Bulk-import lookup: given (programId, code) pairs, return matching levels.
   * One IN-query on programIds + IN-query on codes; we filter the cross-product
   * down to the requested pairs in memory.
   */
  async findByProgramIdsAndCodes(
    items: Array<{ programId: number; code: string }>,
  ): Promise<
    Array<{
      id: number;
      programId: number;
      streamId: number;
      code: string;
      name: string;
    }>
  > {
    if (!items.length) return [];
    const programIds = Array.from(new Set(items.map((i) => i.programId)));
    const codes = Array.from(new Set(items.map((i) => i.code)));
    const rows = await this.findAll({
      where: {
        programId: { [Op.in]: programIds },
        code: { [Op.in]: codes },
      } as any,
      attributes: ["id", "programId", "streamId", "code", "name"],
    } as any);
    const wanted = new Set(items.map((i) => `${i.programId}|${i.code}`));
    return rows
      .filter((r) => wanted.has(`${r.programId}|${r.code}`))
      .map((r) => ({
        id: r.id,
        programId: r.programId,
        streamId: r.streamId,
        code: r.code,
        name: r.name,
      }));
  }
}
