import { Injectable } from "@nestjs/common";
import { Op } from "@sequelize/core";
import { ErrorException } from "@shared/errors/error-exception";
import { ProgramRepository } from "../../infrastructure/repositories/program.repository";
import { CITrainingLevelRepository } from "../../infrastructure/repositories/ci-training-level.repository";
import { LevelRepository } from "../../infrastructure/repositories/level.repository";
import { CITrainingLevelMapper } from "../../infrastructure/mappers/ci-training-level.mapper";
import { CITrainingLevelEntity } from "../../domain/entities/ci-training-level.entity";
import type {
  CITrainingLevelProps,
  CITrainingLevelUpdatePatch,
} from "../../domain/entities/ci-training-level.entity";
import {
  CiTrainingLevelNotFoundError,
  ProgramNotFoundError,
} from "../../academic-catalog.errors";
import { CreateCiTrainingLevelDto } from "../dto/create-ci-training-level.dto";
import { UpdateCiTrainingLevelDto } from "../dto/update-ci-training-level.dto";

@Injectable()
export class CITrainingLevelService {
  constructor(
    private readonly programRepo: ProgramRepository,
    private readonly trainingLevelRepo: CITrainingLevelRepository,
    private readonly levelRepo: LevelRepository,
  ) {}

  async findById(id: number): Promise<CITrainingLevelProps | null> {
    const row = await this.trainingLevelRepo.findById(id);
    return row ? CITrainingLevelMapper.toDomain(row).toProps() : null;
  }

  async findByProgram(programId: number): Promise<CITrainingLevelProps[]> {
    const rows = await this.trainingLevelRepo.findAll({
      where: { programId } as any,
      order: [
        ["displayOrder", "ASC"],
        ["id", "ASC"],
      ],
    } as any);
    return rows.map((row) => CITrainingLevelMapper.toDomain(row).toProps());
  }

  async createTrainingLevel(
    dto: CreateCiTrainingLevelDto,
    adminId: number,
  ): Promise<CITrainingLevelProps> {
    await this.requireProgram(dto.programId);
    await this.assertUnique(dto.programId, dto.code, dto.displayOrder);

    const entity = CITrainingLevelEntity.create({
      ...dto,
      createdBy: adminId,
      updatedBy: adminId,
    });
    const row = await this.trainingLevelRepo.create(
      CITrainingLevelMapper.toCreateValues(entity) as any,
    );
    return CITrainingLevelMapper.toDomain(row).toProps();
  }

  async updateTrainingLevel(
    id: number,
    dto: UpdateCiTrainingLevelDto,
    adminId: number,
  ): Promise<CITrainingLevelProps> {
    const row = await this.trainingLevelRepo.findById(id);
    if (!row) throw new CiTrainingLevelNotFoundError();

    const current = CITrainingLevelMapper.toDomain(row).toProps();
    await this.assertUnique(
      current.programId,
      dto.code ?? current.code,
      dto.displayOrder ?? current.displayOrder,
      id,
    );

    const patch: CITrainingLevelUpdatePatch = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.code !== undefined) patch.code = dto.code;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.durationInDays !== undefined)
      patch.durationInDays = dto.durationInDays;
    if (dto.fee !== undefined) patch.fee = dto.fee;
    if (dto.theoryTotalMarks !== undefined)
      patch.theoryTotalMarks = dto.theoryTotalMarks;
    if (dto.theoryPassMark !== undefined)
      patch.theoryPassMark = dto.theoryPassMark;
    if (dto.practicalTotalMarks !== undefined)
      patch.practicalTotalMarks = dto.practicalTotalMarks;
    if (dto.practicalPassMark !== undefined)
      patch.practicalPassMark = dto.practicalPassMark;
    if (dto.practicalMarksRequired !== undefined)
      patch.practicalMarksRequired = dto.practicalMarksRequired;
    if (dto.displayOrder !== undefined) patch.displayOrder = dto.displayOrder;
    if (dto.isActive !== undefined) patch.isActive = dto.isActive;

    const entity = CITrainingLevelMapper.toDomain(row).update(patch, adminId);
    const [updatedCount] = await this.trainingLevelRepo.update(
      { id } as any,
      CITrainingLevelMapper.toUpdateValues(entity) as any,
    );
    if (updatedCount === 0) throw new CiTrainingLevelNotFoundError();

    const updated = await this.trainingLevelRepo.findById(id);
    if (!updated) throw new CiTrainingLevelNotFoundError();
    return CITrainingLevelMapper.toDomain(updated).toProps();
  }

  async getStudentLevelMappings(ciTrainingLevelId: number) {
    const row = await this.trainingLevelRepo.findById(ciTrainingLevelId);
    if (!row) throw new CiTrainingLevelNotFoundError();
    return this.levelRepo.findByCiTrainingLevelId(ciTrainingLevelId);
  }

  async setStudentLevelMappings(
    ciTrainingLevelId: number,
    levelIds: number[],
    programId: number,
  ) {
    const ciLevel = await this.trainingLevelRepo.findById(ciTrainingLevelId);
    if (!ciLevel) throw new CiTrainingLevelNotFoundError();

    const uniqueIds = [
      ...new Set(levelIds.filter((id) => Number.isInteger(id) && id > 0)),
    ];
    if (uniqueIds.length) {
      const levels = await this.levelRepo.findByIds(uniqueIds);
      if (levels.length !== uniqueIds.length) {
        throw new ErrorException(
          "BAD_REQUEST",
          "One or more student level IDs not found",
        );
      }
      const wrongProgram = levels.filter(
        (l) => (l as any).programId !== programId,
      );
      if (wrongProgram.length) {
        throw new ErrorException(
          "BAD_REQUEST",
          "All student levels must belong to the same program",
        );
      }
    }

    const currentMapped =
      await this.levelRepo.findByCiTrainingLevelId(ciTrainingLevelId);
    const toUnmap = currentMapped.filter((l) => !uniqueIds.includes(l.id));
    if (toUnmap.length) {
      await this.levelRepo.updateCiTrainingLevelMapping(
        toUnmap.map((l) => l.id),
        null,
      );
    }
    if (uniqueIds.length) {
      await this.levelRepo.updateCiTrainingLevelMapping(
        uniqueIds,
        ciTrainingLevelId,
      );
    }
    return this.levelRepo.findByCiTrainingLevelId(ciTrainingLevelId);
  }

  async deleteTrainingLevel(id: number): Promise<number> {
    const row = await this.trainingLevelRepo.findById(id);
    if (!row) throw new CiTrainingLevelNotFoundError();
    return this.trainingLevelRepo.destroy({ id } as any);
  }

  private async requireProgram(programId: number): Promise<void> {
    if (!(await this.programRepo.exists(programId))) {
      throw new ProgramNotFoundError();
    }
  }

  private async assertUnique(
    programId: number,
    code: string,
    displayOrder: number,
    excludeId?: number,
  ): Promise<void> {
    const [dupCode, dupOrder] = await Promise.all([
      this.trainingLevelRepo.findDuplicateCode(programId, code, excludeId),
      this.trainingLevelRepo.findDuplicateDisplayOrder(
        programId,
        displayOrder,
        excludeId,
      ),
    ]);
    if (dupCode) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Code already exists for this program",
      );
    }
    if (dupOrder) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Display order already exists for this program",
      );
    }
  }
}
