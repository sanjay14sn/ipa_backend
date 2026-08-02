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
    // Keep the program's nextLevelId chain consistent — the new level may sit
    // between two existing ones, giving the predecessor a new `next`.
    await this.recomputeProgramChain(dto.programId);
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
    // displayOrder may have changed — recompute the chain. programId is
    // immutable on update, so only this one program's chain is affected.
    await this.recomputeProgramChain(current.programId);
    return CITrainingLevelMapper.toDomain(updated).toProps();
  }

  /**
   * Walks a program's CI training levels in `displayOrder` ASC and points every
   * level's `nextLevelId` at its immediate successor; the last level's pointer
   * is nulled (terminal). Mirrors `LevelService.recomputeSameStreamChain` but
   * scoped by program — CI levels have no cross-program transitions. Cheap: one
   * program's rows plus at most one update per changed row.
   */
  async recomputeProgramChain(programId: number): Promise<void> {
    const ordered = await this.trainingLevelRepo.findAll({
      where: { programId } as any,
      order: [
        ["displayOrder", "ASC"],
        ["id", "ASC"],
      ],
    } as any);
    if (ordered.length === 0) return;

    for (let i = 0; i < ordered.length - 1; i++) {
      const me = ordered[i];
      const next = ordered[i + 1];
      if (me.nextLevelId !== next.id) {
        await this.trainingLevelRepo.update(
          { id: me.id } as any,
          { nextLevelId: next.id } as any,
        );
      }
    }

    const last = ordered[ordered.length - 1];
    if (last.nextLevelId != null) {
      await this.trainingLevelRepo.update(
        { id: last.id } as any,
        { nextLevelId: null } as any,
      );
    }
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
    const programId = row.programId;
    const result = await this.trainingLevelRepo.destroy({ id } as any);
    // The removed level may have been another level's `nextLevelId`; recompute
    // rewrites that predecessor's pointer to the new successor (or null).
    await this.recomputeProgramChain(programId);
    return result;
  }

  private async requireProgram(programId: number): Promise<void> {
    if (!(await this.programRepo.exists(programId))) {
      throw new ProgramNotFoundError();
    }
  }

  /** Eager-uniqueness probe for the CI training level form. Advisory only. */
  async checkAvailability(
    programId: number,
    field: "code" | "displayOrder",
    value: string,
    excludeId?: number,
  ): Promise<{ available: boolean }> {
    const dup =
      field === "code"
        ? await this.trainingLevelRepo.findDuplicateCode(
            programId,
            value.trim(),
            excludeId,
          )
        : await this.trainingLevelRepo.findDuplicateDisplayOrder(
            programId,
            Number(value),
            excludeId,
          );
    return { available: !dup };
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
    const dupFields: Record<string, string> = {};
    if (dupCode) {
      dupFields.code = "Code already exists for this program";
    }
    if (dupOrder) {
      dupFields.displayOrder = "Display order already exists for this program";
    }
    if (Object.keys(dupFields).length > 0) {
      throw new ErrorException("DUPLICATE_VALUE", {
        message: Object.values(dupFields).join("; "),
        details: { fields: dupFields },
      });
    }
  }
}
