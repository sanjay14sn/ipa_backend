import { Injectable } from '@nestjs/common';
import { Op } from '@sequelize/core';
import { ErrorException } from '@shared/errors/error-exception';
import { CreateCiTrainingPackageDto } from '../dto/create-ci-training-package.dto';
import { UpdateCiTrainingPackageDto } from '../dto/update-ci-training-package.dto';
import { ProgramRepository } from '../../infrastructure/repositories/program.repository';
import { CITrainingLevelRepository } from '../../infrastructure/repositories/ci-training-level.repository';
import { CITrainingPackageRepository } from '../../infrastructure/repositories/ci-training-package.repository';
import { CITrainingPackageLevelRepository } from '../../infrastructure/repositories/ci-training-package-level.repository';

@Injectable()
export class CITrainingPackageService {
  constructor(
    private readonly programs: ProgramRepository,
    private readonly trainingLevels: CITrainingLevelRepository,
    private readonly packages: CITrainingPackageRepository,
    private readonly packageLevels: CITrainingPackageLevelRepository,
  ) {}

  private normalizeLevelIds(levelIds: number[]): number[] {
    return [...new Set(levelIds.filter((id) => Number.isInteger(id) && id > 0))];
  }

  private async resolveAndValidateLevels(programId: number, levelIds: number[]) {
    const normalized = this.normalizeLevelIds(levelIds);
    if (normalized.length < 3) {
      throw new ErrorException(
        'BAD_REQUEST',
        'A training package must include at least 3 training levels',
      );
    }
    const levels = await this.trainingLevels.findAll({
      where: { id: { [Op.in]: normalized }, programId } as any,
      order: [['displayOrder', 'ASC']],
    } as any);
    if (levels.length !== normalized.length) {
      throw new ErrorException(
        'BAD_REQUEST',
        'All package levels must belong to the selected program',
      );
    }

    for (let i = 1; i < levels.length; i += 1) {
      if (levels[i].displayOrder !== levels[i - 1].displayOrder + 1) {
        throw new ErrorException(
          'BAD_REQUEST',
          'Training package levels must be contiguous by display order',
        );
      }
    }
    return levels;
  }

  private async assertUnique(
    programId: number,
    code: string,
    packageOrder: number,
    excludeId?: number,
  ) {
    const [dupCode, dupOrder] = await Promise.all([
      this.packages.findDuplicateCode(programId, code, excludeId),
      this.packages.findDuplicateOrder(programId, packageOrder, excludeId),
    ]);
    if (dupCode) {
      throw new ErrorException(
        'BAD_REQUEST',
        'Package code already exists for this program',
      );
    }
    if (dupOrder) {
      throw new ErrorException(
        'BAD_REQUEST',
        'Package order already exists for this program',
      );
    }
  }

  private async toResponse(packageId: number) {
    const pkg = await this.packages.findById(packageId);
    if (!pkg) throw new ErrorException('NOT_FOUND', 'Package not found');
    const mappings = await this.packageLevels.findByPackage(packageId);
    return {
      ...pkg.get({ plain: true }),
      trainingLevelIds: mappings.map((row) => row.trainingLevelId),
    };
  }

  async listByProgram(programId: number) {
    const rows = await this.packages.findByProgram(programId);
    if (!rows.length) return [];
    const mappings = await this.packageLevels.findByPackages(rows.map((row) => row.id));
    const map = new Map<number, number[]>();
    for (const row of mappings) {
      const list = map.get(row.packageId) ?? [];
      list.push(row.trainingLevelId);
      map.set(row.packageId, list);
    }
    return rows.map((row) => ({
      ...row.get({ plain: true }),
      trainingLevelIds: map.get(row.id) ?? [],
    }));
  }

  async create(dto: CreateCiTrainingPackageDto, adminId: number) {
    if (!(await this.programs.exists(dto.programId))) {
      throw new ErrorException('NOT_FOUND', 'Program not found');
    }
    await this.assertUnique(dto.programId, dto.code, dto.packageOrder);
    const levels = await this.resolveAndValidateLevels(
      dto.programId,
      dto.trainingLevelIds,
    );

    const pkg = await this.packages.create({
      programId: dto.programId,
      name: dto.name,
      code: dto.code,
      description: dto.description ?? null,
      packageOrder: dto.packageOrder,
      fee: dto.fee,
      isActive: true,
      createdBy: adminId,
      updatedBy: adminId,
    } as any);

    await this.packageLevels.replacePackageLevels(
      pkg.id,
      levels.map((level, index) => ({
        trainingLevelId: level.id,
        displayOrder: index + 1,
      })),
    );

    return this.toResponse(pkg.id);
  }

  async update(id: number, dto: UpdateCiTrainingPackageDto, adminId: number) {
    const existing = await this.packages.findById(id);
    if (!existing) throw new ErrorException('NOT_FOUND', 'Package not found');

    const code = dto.code ?? existing.code;
    const packageOrder = dto.packageOrder ?? existing.packageOrder;
    await this.assertUnique(existing.programId, code, packageOrder, id);

    await this.packages.update(
      { id } as any,
      {
        name: dto.name ?? existing.name,
        code,
        description:
          dto.description !== undefined ? dto.description : existing.description,
        packageOrder,
        fee: dto.fee ?? existing.fee,
        isActive: dto.isActive ?? existing.isActive,
        updatedBy: adminId,
      } as any,
    );

    if (dto.trainingLevelIds?.length) {
      const levels = await this.resolveAndValidateLevels(
        existing.programId,
        dto.trainingLevelIds,
      );
      await this.packageLevels.replacePackageLevels(
        id,
        levels.map((level, index) => ({
          trainingLevelId: level.id,
          displayOrder: index + 1,
        })),
      );
    }

    return this.toResponse(id);
  }
}
