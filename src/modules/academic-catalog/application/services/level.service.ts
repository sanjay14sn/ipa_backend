import { Injectable } from "@nestjs/common";
import { ProgramRepository } from "../../infrastructure/repositories/program.repository";
import { StreamRepository } from "../../infrastructure/repositories/stream.repository";
import { LevelRepository } from "../../infrastructure/repositories/level.repository";
import { StreamTransitionRepository } from "../../infrastructure/repositories/stream-transition.repository";
import { LevelMapper } from "../../infrastructure/mappers/level.mapper";
import { LevelEntity } from "../../domain/entities/level.entity";
import type { LevelProps } from "../../domain/entities/level.entity";
import type { LevelUpdatePatch } from "../../domain/entities/level.entity";
import {
  LevelNotFoundError,
  ProgramNotFoundError,
  StreamNotFoundError,
} from "../../academic-catalog.errors";
import { ErrorException } from "@shared/errors/error-exception";
import { CreateLevelDto } from "../dto/create-level.dto";
import { UpdateLevelDto } from "../dto/update-level.dto";
import { StudentRepository } from "../../../students/infrastructure/repositories/student.repository";

/**
 * Shape returned by `getEligiblePreviousLevels` — one candidate per row,
 * combining same-stream predecessors with cross-stream transition sources.
 */
export interface EligiblePreviousLevel {
  id: number;
  code: string;
  name: string;
  streamId: number;
  streamName: string;
  displayOrder: number;
  totalMarks: number;
  /** True when the candidate comes from an incoming StreamTransition. */
  viaTransition: boolean;
}

@Injectable()
export class LevelService {
  constructor(
    private readonly programRepo: ProgramRepository,
    private readonly streamRepo: StreamRepository,
    private readonly levelRepo: LevelRepository,
    private readonly transitionRepo: StreamTransitionRepository,
    private readonly students: StudentRepository,
  ) {}

  async levelFindById(id: number): Promise<LevelProps | null> {
    const row = await this.levelRepo.findById(id);
    return row ? LevelMapper.toDomain(row).toProps() : null;
  }

  /** Eager-uniqueness probe for the level form. Advisory only. */
  async checkDisplayOrderAvailability(
    streamId: number,
    displayOrder: number,
    excludeId?: number,
  ): Promise<{ available: boolean }> {
    const dup = await this.levelRepo.findDuplicateDisplayOrder(
      streamId,
      displayOrder,
      excludeId,
    );
    return { available: !dup };
  }

  async levelFindByProgram(programId: number): Promise<LevelProps[]> {
    const rows = await this.levelRepo.findAll({
      where: { programId } as any,
    } as any);
    return rows.map((r) => LevelMapper.toDomain(r).toProps());
  }

  /** All levels across programs (admin roster level filter). Small catalog. */
  async levelFindAll(): Promise<LevelProps[]> {
    const rows = await this.levelRepo.findAll({
      order: [
        ["programId", "ASC"],
        ["displayOrder", "ASC"],
      ],
      // Domain-bounded: the level catalog is a few dozen rows.
      limit: 1000,
    } as any);
    return rows.map((r) => LevelMapper.toDomain(r).toProps());
  }

  async levelFindByStream(streamId: number): Promise<LevelProps[]> {
    const rows = await this.levelRepo.findAll({
      where: { streamId } as any,
      order: [["displayOrder", "ASC"]],
    } as any);
    return rows.map((r) => LevelMapper.toDomain(r).toProps());
  }

  async levelFindNextInStream(
    streamId: number,
    afterDisplayOrder: number,
  ): Promise<LevelProps | null> {
    const row = await this.levelRepo.findNextAfterDisplayOrder(
      streamId,
      afterDisplayOrder,
    );
    return row ? LevelMapper.toDomain(row).toProps() : null;
  }

  async createLevel(dto: CreateLevelDto, adminId: number): Promise<LevelProps> {
    await this.requireProgram(dto.programId);
    const streamRow = await this.streamRepo.findById(dto.streamId);
    if (!streamRow) throw new StreamNotFoundError();
    const streamProgram = await this.resolveStreamProgramId(dto.streamId);
    const entity = LevelEntity.create({
      name: dto.name,
      code: dto.code,
      streamId: dto.streamId,
      programId: dto.programId,
      displayOrder: dto.displayOrder,
      totalMarks: dto.totalMarks,
      passMark: dto.passMark,
      durationInMonths: dto.durationInMonths,
      ciTrainingLevelId: dto.ciTrainingLevelId,
      isActive: dto.isActive,
      createdBy: adminId,
      updatedBy: adminId,
    });
    entity.assertStreamBelongsToProgram(streamProgram);
    const dup = await this.levelRepo.findDuplicateDisplayOrder(
      dto.streamId,
      dto.displayOrder,
    );
    if (dup) {
      throw new ErrorException("DUPLICATE_VALUE", {
        message: "Display order already exists for this stream",
        details: {
          fields: {
            displayOrder: "Display order already exists for this stream",
          },
        },
      });
    }
    const row = await this.levelRepo.create(
      LevelMapper.toCreateValues(entity) as any,
    );
    // Keep the stream's nextLevelId chain consistent — the newly inserted
    // level may sit between two existing ones, which means the predecessor
    // now has a new `next`.
    await this.recomputeSameStreamChain(dto.streamId);
    return LevelMapper.toDomain(row).toProps();
  }

  /**
   * Walks a stream's levels in `displayOrder` ASC and sets every level's
   * `nextLevelId` to the immediate successor. The LAST level's existing
   * cross-stream `nextLevelId` (a stream transition target) is preserved;
   * if its current `nextLevelId` points within the same stream (i.e. stale
   * from a previous chain) it's nulled out. Cheap — one stream worth of
   * rows + at most one bulk update per row.
   */
  async recomputeSameStreamChain(streamId: number): Promise<void> {
    const ordered = await this.levelRepo.findAll({
      where: { streamId } as any,
      order: [["displayOrder", "ASC"]],
    } as any);
    if (ordered.length === 0) return;

    for (let i = 0; i < ordered.length - 1; i++) {
      const me = ordered[i];
      const next = ordered[i + 1];
      if (me.nextLevelId !== next.id) {
        await this.levelRepo.update(
          { id: me.id } as any,
          { nextLevelId: next.id } as any,
        );
      }
    }

    // Last level: if its `nextLevelId` currently points within THIS stream,
    // that's a stale value (the new last belongs to no successor). Null it.
    // If it points outside the stream, it's a transition target — leave it.
    const last = ordered[ordered.length - 1];
    if (last.nextLevelId != null) {
      const target = await this.levelRepo.findById(last.nextLevelId);
      if (!target || target.streamId === streamId) {
        await this.levelRepo.update(
          { id: last.id } as any,
          { nextLevelId: null } as any,
        );
      }
    }
  }

  async updateLevel(
    id: number,
    dto: UpdateLevelDto,
    adminId: number,
  ): Promise<LevelProps> {
    const row = await this.levelRepo.findById(id);
    if (!row) throw new LevelNotFoundError();
    const cur = LevelMapper.toDomain(row).toProps();
    const nextStreamId = dto.streamId ?? cur.streamId;
    const nextProgramId = dto.programId ?? cur.programId;
    const nextOrder = dto.displayOrder ?? cur.displayOrder;

    if (dto.programId != null || dto.streamId != null) {
      await this.requireProgram(nextProgramId);
      const streamRow = await this.streamRepo.findById(nextStreamId);
      if (!streamRow) throw new StreamNotFoundError();
      const streamProgram = await this.resolveStreamProgramId(nextStreamId);
      if (streamProgram != null && streamProgram !== nextProgramId) {
        throw new ErrorException(
          "BAD_REQUEST",
          "Stream does not belong to this program",
        );
      }
    }

    if (dto.displayOrder !== undefined || dto.streamId !== undefined) {
      const dup = await this.levelRepo.findDuplicateDisplayOrder(
        nextStreamId,
        nextOrder,
        id,
      );
      if (dup) {
        throw new ErrorException("DUPLICATE_VALUE", {
          message: "Display order already exists for this stream",
          details: {
            fields: {
              displayOrder: "Display order already exists for this stream",
            },
          },
        });
      }
    }

    const patch: LevelUpdatePatch = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.code !== undefined) patch.code = dto.code;
    if (dto.streamId !== undefined) patch.streamId = dto.streamId;
    if (dto.programId !== undefined) patch.programId = dto.programId;
    if (dto.displayOrder !== undefined) patch.displayOrder = dto.displayOrder;
    if (dto.totalMarks !== undefined) patch.totalMarks = dto.totalMarks;
    if (dto.passMark !== undefined) patch.passMark = dto.passMark;
    if (dto.durationInMonths !== undefined)
      patch.durationInMonths = dto.durationInMonths;
    if (dto.ciTrainingLevelId !== undefined)
      patch.ciTrainingLevelId = dto.ciTrainingLevelId;
    if (dto.isActive !== undefined) patch.isActive = dto.isActive;

    const entity = LevelMapper.toDomain(row).update(patch, adminId);
    const [n] = await this.levelRepo.update(
      { id } as any,
      LevelMapper.toUpdateValues(entity) as any,
    );
    if (n === 0) throw new LevelNotFoundError();
    const updated = await this.levelRepo.findById(id);
    if (!updated) throw new LevelNotFoundError();
    // Recompute the chain for both the old and new stream when the level
    // moved (or just the one stream when it didn't).
    await this.recomputeSameStreamChain(updated.streamId);
    if (cur.streamId !== updated.streamId) {
      await this.recomputeSameStreamChain(cur.streamId);
    }
    return LevelMapper.toDomain(updated).toProps();
  }

  async deleteLevel(id: number): Promise<number> {
    const row = await this.levelRepo.findById(id);
    if (!row) throw new LevelNotFoundError();
    const enrolled = await this.students.countByLevelId(id);
    if (enrolled > 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Cannot delete level with enrolled students",
      );
    }
    const removedStreamId = row.streamId;
    const result = await this.levelRepo.destroy({ id } as any);
    // The level just removed may have been someone else's nextLevelId — the
    // chain recompute will rewrite that predecessor's pointer to the new
    // successor (or null if there isn't one).
    await this.recomputeSameStreamChain(removedStreamId);
    return result;
  }

  /**
   * Returns valid `previousLevel` candidates for a current level via a
   * single inverse query on the denormalized `Level.nextLevelId` chain.
   * Same-stream predecessors and cross-stream transition sources come back
   * in one shot — a predecessor is `viaTransition` iff its stream differs
   * from the current level's stream. Empty when the level is the first of
   * its stream and no transition lands on it.
   */
  async getEligiblePreviousLevels(
    currentLevelId: number,
  ): Promise<EligiblePreviousLevel[]> {
    const current = await this.levelRepo.findById(currentLevelId);
    if (!current) throw new LevelNotFoundError();

    const predecessors = await this.levelRepo.findByPredecessors(currentLevelId);
    if (predecessors.length === 0) return [];

    // Batch-fetch stream names so we can label `viaTransition` candidates.
    const streamIds = Array.from(new Set(predecessors.map((p) => p.streamId)));
    const streams = await this.streamRepo.findByIds(streamIds);
    const streamNameById = new Map(streams.map((s) => [s.id, s.name]));

    return predecessors.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      streamId: p.streamId,
      streamName: streamNameById.get(p.streamId) ?? "",
      displayOrder: p.displayOrder,
      totalMarks: p.totalMarks,
      viaTransition: p.streamId !== current.streamId,
    }));
  }

  /** Cross-context: certification promotion */
  async findLevelByStreamProgramDisplayOrder(
    streamId: number,
    programId: number,
    displayOrder: number,
  ): Promise<LevelProps | null> {
    const row = await this.levelRepo.findByStreamProgramDisplayOrder(
      streamId,
      programId,
      displayOrder,
    );
    return row ? LevelMapper.toDomain(row).toProps() : null;
  }

  private async requireProgram(programId: number): Promise<void> {
    if (!(await this.programRepo.exists(programId))) {
      throw new ProgramNotFoundError();
    }
  }

  private async resolveStreamProgramId(
    streamId: number,
  ): Promise<number | null> {
    const stream = await this.streamRepo.findById(streamId);
    if (!stream) return null;
    if (stream.programId != null) return stream.programId;
    const level = await this.levelRepo.findFirstByStreamId(streamId);
    return level ? level.programId : null;
  }
}
