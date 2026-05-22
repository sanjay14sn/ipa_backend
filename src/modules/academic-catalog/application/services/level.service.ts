import { Injectable } from '@nestjs/common';
import { ProgramRepository } from '../../infrastructure/repositories/program.repository';
import { StreamRepository } from '../../infrastructure/repositories/stream.repository';
import { LevelRepository } from '../../infrastructure/repositories/level.repository';
import { LevelMapper } from '../../infrastructure/mappers/level.mapper';
import { LevelEntity } from '../../domain/entities/level.entity';
import type { LevelProps } from '../../domain/entities/level.entity';
import type { LevelUpdatePatch } from '../../domain/entities/level.entity';
import {
  LevelNotFoundError,
  ProgramNotFoundError,
  StreamNotFoundError,
} from '../../academic-catalog.errors';
import { ErrorException } from '@shared/errors/error-exception';
import { CreateLevelDto } from '../dto/create-level.dto';
import { UpdateLevelDto } from '../dto/update-level.dto';
import { StudentRepository } from '../../../students/infrastructure/repositories/student.repository';

@Injectable()
export class LevelService {
  constructor(
    private readonly programRepo: ProgramRepository,
    private readonly streamRepo: StreamRepository,
    private readonly levelRepo: LevelRepository,
    private readonly students: StudentRepository,
  ) {}

  async levelFindById(id: number): Promise<LevelProps | null> {
    const row = await this.levelRepo.findById(id);
    return row ? LevelMapper.toDomain(row).toProps() : null;
  }

  async levelFindByProgram(programId: number): Promise<LevelProps[]> {
    const rows = await this.levelRepo.findAll({
      where: { programId } as any,
    } as any);
    return rows.map((r) => LevelMapper.toDomain(r).toProps());
  }

  async levelFindByStream(streamId: number): Promise<LevelProps[]> {
    const rows = await this.levelRepo.findAll({
      where: { streamId } as any,
      order: [['displayOrder', 'ASC']],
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

  async createLevel(
    dto: CreateLevelDto,
    adminId: number,
  ): Promise<LevelProps> {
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
      throw new ErrorException(
        'BAD_REQUEST',
        'Display order already exists for this stream',
      );
    }
    const row = await this.levelRepo.create(
      LevelMapper.toCreateValues(entity) as any,
    );
    return LevelMapper.toDomain(row).toProps();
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
          'BAD_REQUEST',
          'Stream does not belong to this program',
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
        throw new ErrorException(
          'BAD_REQUEST',
          'Display order already exists for this stream',
        );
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
    return LevelMapper.toDomain(updated).toProps();
  }

  async deleteLevel(id: number): Promise<number> {
    const row = await this.levelRepo.findById(id);
    if (!row) throw new LevelNotFoundError();
    const enrolled = await this.students.countByLevelId(id);
    if (enrolled > 0) {
      throw new ErrorException(
        'BAD_REQUEST',
        'Cannot delete level with enrolled students',
      );
    }
    return this.levelRepo.destroy({ id } as any);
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
