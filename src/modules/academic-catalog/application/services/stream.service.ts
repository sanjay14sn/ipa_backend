import { Injectable } from "@nestjs/common";
import { ProgramRepository } from "../../infrastructure/repositories/program.repository";
import { StreamRepository } from "../../infrastructure/repositories/stream.repository";
import { LevelRepository } from "../../infrastructure/repositories/level.repository";
import { StreamTransitionRepository } from "../../infrastructure/repositories/stream-transition.repository";
import { StreamMapper } from "../../infrastructure/mappers/stream.mapper";
import { StreamTransitionMapper } from "../../infrastructure/mappers/stream-transition.mapper";
import { StreamEntity } from "../../domain/entities/stream.entity";
import { StreamTransitionEntity } from "../../domain/entities/stream-transition.entity";
import type { StreamProps } from "../../domain/entities/stream.entity";
import type { StreamTransitionProps } from "../../domain/entities/stream-transition.entity";
import type { StreamUpdatePatch } from "../../domain/entities/stream.entity";
import type { StreamTransitionUpdatePatch } from "../../domain/entities/stream-transition.entity";
import {
  ProgramNotFoundError,
  StreamNotFoundError,
  StreamTransitionNotFoundError,
} from "../../academic-catalog.errors";
import { ErrorException } from "@shared/errors/error-exception";
import { CreateStreamDto } from "../dto/create-stream.dto";
import { UpdateStreamDto } from "../dto/update-stream.dto";
import { CreateStreamTransitionDto } from "../dto/create-stream-transition.dto";
import { UpdateStreamTransitionDto } from "../dto/update-stream-transition.dto";

@Injectable()
export class StreamService {
  constructor(
    private readonly programRepo: ProgramRepository,
    private readonly streamRepo: StreamRepository,
    private readonly levelRepo: LevelRepository,
    private readonly streamTransitionRepo: StreamTransitionRepository,
  ) {}

  async listStreams(): Promise<StreamProps[]> {
    const rows = await this.streamRepo.findAll();
    return rows.map((r) => StreamMapper.toDomain(r).toProps());
  }

  async streamsForProgram(programId: number): Promise<StreamProps[]> {
    const direct = await this.streamRepo.findAllForProgram(programId);
    const baseStreams =
      direct.length > 0
        ? direct.map((r) => StreamMapper.toDomain(r).toProps())
        : await (async () => {
            const streamIds =
              await this.levelRepo.findStreamIdsForProgram(programId);
            if (streamIds.length === 0) return [];
            const streams = await this.streamRepo.findByIds(streamIds);
            return streams.map((r) => StreamMapper.toDomain(r).toProps());
          })();

    const counts = await Promise.all(
      baseStreams.map(
        async (stream) =>
          [stream.id, await this.levelRepo.countByStreamId(stream.id)] as const,
      ),
    );

    const countMap = new Map(counts);
    return baseStreams.map((stream) => ({
      ...stream,
      levelCount: countMap.get(stream.id) ?? 0,
    })) as StreamProps[];
  }

  async createStream(
    dto: CreateStreamDto,
    adminId: number,
  ): Promise<StreamProps> {
    await this.requireProgram(dto.programId);
    const entity = StreamEntity.create({
      name: dto.name,
      programId: dto.programId,
      minAge: dto.minAge ?? null,
      maxAge: dto.maxAge ?? null,
      displayOrder: dto.displayOrder,
      description: dto.description ?? null,
      isActive: dto.isActive,
      hasStartingKit: dto.hasStartingKit,
      createdBy: adminId,
      updatedBy: adminId,
    });
    const row = await this.streamRepo.create(
      StreamMapper.toCreateValues(entity) as any,
    );
    return StreamMapper.toDomain(row).toProps();
  }

  async updateStream(
    id: number,
    dto: UpdateStreamDto,
    adminId: number,
  ): Promise<StreamProps> {
    const row = await this.streamRepo.findById(id);
    if (!row) throw new StreamNotFoundError();
    if (dto.programId != null) await this.requireProgram(dto.programId);
    const patch: StreamUpdatePatch = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.programId !== undefined) patch.programId = dto.programId;
    if (dto.minAge !== undefined) patch.minAge = dto.minAge;
    if (dto.maxAge !== undefined) patch.maxAge = dto.maxAge;
    if (dto.displayOrder !== undefined) patch.displayOrder = dto.displayOrder;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.isActive !== undefined) patch.isActive = dto.isActive;
    if (dto.hasStartingKit !== undefined)
      patch.hasStartingKit = dto.hasStartingKit;
    const entity = StreamMapper.toDomain(row).update(patch, adminId);
    const [n] = await this.streamRepo.update(
      { id } as any,
      StreamMapper.toUpdateValues(entity) as any,
    );
    if (n === 0) throw new StreamNotFoundError();
    const updated = await this.streamRepo.findById(id);
    if (!updated) throw new StreamNotFoundError();
    return StreamMapper.toDomain(updated).toProps();
  }

  async deleteStream(id: number): Promise<number> {
    const row = await this.streamRepo.findById(id);
    if (!row) throw new StreamNotFoundError();
    const levelCount = await this.levelRepo.countByStreamId(id);
    StreamMapper.toDomain(row).assertCanDelete(levelCount);
    await this.streamTransitionRepo.destroyForStream(id);
    return this.streamRepo.destroy({ id } as any);
  }

  async transitionsForProgram(
    programId: number,
  ): Promise<StreamTransitionProps[]> {
    const rows = await this.streamTransitionRepo.findForProgram(programId);
    return rows.map((r) => StreamTransitionMapper.toDomain(r).toProps());
  }

  /** Eager-uniqueness probe for the stream-transition form. Advisory only. */
  async checkTransitionAvailability(
    programId: number,
    fromStreamId: number,
    excludeId?: number,
  ): Promise<{ available: boolean }> {
    const existing = await this.streamTransitionRepo.findExistingForFromStream(
      programId,
      fromStreamId,
      excludeId,
    );
    return { available: !existing };
  }

  async createStreamTransition(
    dto: CreateStreamTransitionDto,
    adminId: number,
  ): Promise<StreamTransitionProps> {
    await this.requireProgram(dto.programId);
    const entity = StreamTransitionEntity.create({
      programId: dto.programId,
      fromStreamId: dto.fromStreamId,
      toStreamId: dto.toStreamId,
      toLevelDisplayOrder: dto.toLevelDisplayOrder,
      createdBy: adminId,
      updatedBy: adminId,
    });
    const fromPid = await this.resolveStreamProgramId(dto.fromStreamId);
    const toPid = await this.resolveStreamProgramId(dto.toStreamId);
    if (fromPid !== dto.programId || toPid !== dto.programId) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Streams must belong to the specified program",
      );
    }
    const targetLevel = await this.levelRepo.findByStreamProgramDisplayOrder(
      dto.toStreamId,
      dto.programId,
      dto.toLevelDisplayOrder,
    );
    if (!targetLevel) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Target level (display order) not found in destination stream",
      );
    }
    const existing = await this.streamTransitionRepo.findExistingForFromStream(
      dto.programId,
      dto.fromStreamId,
    );
    if (existing) {
      throw new ErrorException("DUPLICATE_VALUE", {
        message:
          "A transition for this stream already exists; update or delete it first",
        details: {
          fields: {
            fromStreamId:
              "A transition for this stream already exists; update or delete it first",
          },
        },
      });
    }
    const row = await this.streamTransitionRepo.create(
      StreamTransitionMapper.toCreateValues(entity) as any,
    );
    // Materialise the transition into the source stream's last level's
    // `nextLevelId` so the denormalized chain stays consistent.
    await this.applyTransitionToLastLevel(
      dto.fromStreamId,
      targetLevel.id,
    );
    return StreamTransitionMapper.toDomain(row).toProps();
  }

  async updateStreamTransition(
    id: number,
    dto: UpdateStreamTransitionDto,
    adminId: number,
  ): Promise<StreamTransitionProps> {
    const row = await this.streamTransitionRepo.findById(id);
    if (!row) throw new StreamTransitionNotFoundError();
    const cur = StreamTransitionMapper.toDomain(row).toProps();
    const programId = dto.programId ?? cur.programId;
    const fromStreamId = dto.fromStreamId ?? cur.fromStreamId;
    const toStreamId = dto.toStreamId ?? cur.toStreamId;
    const toLevelDisplayOrder =
      dto.toLevelDisplayOrder ?? cur.toLevelDisplayOrder;

    await this.requireProgram(programId);
    const patch: StreamTransitionUpdatePatch = {};
    if (dto.programId !== undefined) patch.programId = dto.programId;
    if (dto.fromStreamId !== undefined) patch.fromStreamId = dto.fromStreamId;
    if (dto.toStreamId !== undefined) patch.toStreamId = dto.toStreamId;
    if (dto.toLevelDisplayOrder !== undefined)
      patch.toLevelDisplayOrder = dto.toLevelDisplayOrder;

    const entity = StreamTransitionMapper.toDomain(row).update(patch, adminId);

    const fromPid = await this.resolveStreamProgramId(fromStreamId);
    const toPid = await this.resolveStreamProgramId(toStreamId);
    if (fromPid !== programId || toPid !== programId) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Streams must belong to the specified program",
      );
    }
    const targetLevel = await this.levelRepo.findByStreamProgramDisplayOrder(
      toStreamId,
      programId,
      toLevelDisplayOrder,
    );
    if (!targetLevel) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Target level (display order) not found in destination stream",
      );
    }

    if (
      dto.fromStreamId !== undefined &&
      dto.fromStreamId !== cur.fromStreamId
    ) {
      const clash = await this.streamTransitionRepo.findExistingForFromStream(
        programId,
        fromStreamId,
        id,
      );
      if (clash) {
        throw new ErrorException(
          "BAD_REQUEST",
          "Another transition already uses this fromStream",
        );
      }
    }

    const [n] = await this.streamTransitionRepo.update(
      { id } as any,
      StreamTransitionMapper.toUpdateValues(entity) as any,
    );
    if (n === 0) throw new StreamTransitionNotFoundError();
    const updated = await this.streamTransitionRepo.findById(id);
    if (!updated) throw new StreamTransitionNotFoundError();
    // Re-materialise: clear the OLD source stream's last-level pointer (if
    // fromStream moved) then set the (possibly new) source's last-level
    // `nextLevelId` to the (possibly new) target id.
    if (
      dto.fromStreamId !== undefined &&
      dto.fromStreamId !== cur.fromStreamId
    ) {
      await this.applyTransitionToLastLevel(cur.fromStreamId, null);
    }
    await this.applyTransitionToLastLevel(fromStreamId, targetLevel.id);
    return StreamTransitionMapper.toDomain(updated).toProps();
  }

  async deleteStreamTransition(id: number): Promise<number> {
    const existing = await this.streamTransitionRepo.findById(id);
    const n = await this.streamTransitionRepo.destroy({ id } as any);
    if (n === 0) throw new StreamTransitionNotFoundError();
    // Detach the cross-stream pointer from the source stream's last level.
    if (existing) {
      await this.applyTransitionToLastLevel(existing.fromStreamId, null);
    }
    return n;
  }

  /**
   * Find the source stream's last level (highest displayOrder) and write
   * `nextLevelId = targetLevelId`. Passing `null` clears it. This is the
   * auto-sync that keeps `Level.nextLevelId` in lockstep with the admin's
   * StreamTransition edits.
   */
  private async applyTransitionToLastLevel(
    fromStreamId: number,
    targetLevelId: number | null,
  ): Promise<void> {
    const last = await this.levelRepo.findLastInStream(fromStreamId);
    if (!last) return;
    if (last.nextLevelId === targetLevelId) return;
    await this.levelRepo.update(
      { id: last.id } as any,
      { nextLevelId: targetLevelId } as any,
    );
  }

  /** Cross-context: certification promotion */
  async findTransitionForProgramFromStream(
    programId: number,
    fromStreamId: number,
  ): Promise<StreamTransitionProps | null> {
    const row = await this.streamTransitionRepo.findOneForProgramFromStream(
      programId,
      fromStreamId,
    );
    return row ? StreamTransitionMapper.toDomain(row).toProps() : null;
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
