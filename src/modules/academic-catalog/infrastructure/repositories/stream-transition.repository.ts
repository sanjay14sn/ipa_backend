import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { StreamTransition } from "../persistence/stream-transition.model";

@Injectable()
export class StreamTransitionRepository extends BaseRepository<
  StreamTransition,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(StreamTransition, s);
  }

  async findForProgram(programId: number): Promise<StreamTransition[]> {
    return this.findAll({
      where: { programId } as any,
      order: [["id", "ASC"]],
    } as any);
  }

  async findExistingForFromStream(
    programId: number,
    fromStreamId: number,
    excludeId?: number,
  ): Promise<StreamTransition | null> {
    const where: Record<string, unknown> = { programId, fromStreamId };
    if (excludeId != null) {
      (where as any).id = { [Op.ne]: excludeId };
    }
    return this.findOne(where as any);
  }

  async destroyForStream(streamId: number): Promise<number> {
    return this.destroy({
      [Op.or]: [{ fromStreamId: streamId }, { toStreamId: streamId }],
    } as any);
  }

  async findOneForProgramFromStream(
    programId: number,
    fromStreamId: number,
  ): Promise<StreamTransition | null> {
    return this.findOne({ programId, fromStreamId } as any);
  }

  /**
   * Reverse lookup — given a target stream + displayOrder (the "landing"
   * position of a transition), return every `StreamTransition` that lands
   * there. Used by `LevelService.getEligiblePreviousLevels` to surface
   * cross-stream previous-level candidates.
   */
  async findIncomingForTarget(
    toStreamId: number,
    toLevelDisplayOrder: number,
  ): Promise<StreamTransition[]> {
    return this.findAll({
      where: { toStreamId, toLevelDisplayOrder } as any,
      order: [["id", "ASC"]],
    } as any);
  }
}
