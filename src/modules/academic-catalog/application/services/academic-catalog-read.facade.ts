import { Injectable } from '@nestjs/common';
import { Op } from '@sequelize/core';
import { CITrainingLevelRepository } from '../../infrastructure/repositories/ci-training-level.repository';
import { LevelRepository } from '../../infrastructure/repositories/level.repository';
import { CITrainingPackageRepository } from '../../infrastructure/repositories/ci-training-package.repository';
import { CITrainingPackageLevelRepository } from '../../infrastructure/repositories/ci-training-package-level.repository';

@Injectable()
export class AcademicCatalogReadFacade {
  constructor(
    private readonly ciTrainingLevels: CITrainingLevelRepository,
    private readonly levels: LevelRepository,
    private readonly packages: CITrainingPackageRepository,
    private readonly packageLevels: CITrainingPackageLevelRepository,
  ) {}

  async findTrainingLevelsByProgram(programId: number) {
    return this.ciTrainingLevels.findAll({
      where: { programId } as any,
      order: [['displayOrder', 'ASC'], ['id', 'ASC']],
    } as any);
  }

  findTrainingLevelById(id: number) {
    return this.ciTrainingLevels.findById(id);
  }

  async mapStudentLevelsToTrainingLevels(levelIds: number[]) {
    const unique = [...new Set(levelIds.filter((id) => Number.isInteger(id) && id > 0))];
    if (!unique.length) return new Map<number, number>();
    const rows = await this.levels.findAll({
      where: { id: { [Op.in]: unique } } as any,
      attributes: ['id', 'ciTrainingLevelId'],
    } as any);
    const out = new Map<number, number>();
    for (const row of rows as Array<{ id: number; ciTrainingLevelId: number | null }>) {
      if (row.ciTrainingLevelId != null) {
        out.set(row.id, row.ciTrainingLevelId);
      }
    }
    return out;
  }

  async listTrainingPackagesByProgram(programId: number) {
    const rows = await this.packages.findByProgram(programId);
    if (!rows.length) return [];
    const mappingRows = await this.packageLevels.findByPackages(
      rows.map((row) => row.id),
    );
    const levelIdsByPackage = new Map<number, number[]>();
    for (const row of mappingRows) {
      const list = levelIdsByPackage.get(row.packageId) ?? [];
      list.push(row.trainingLevelId);
      levelIdsByPackage.set(row.packageId, list);
    }

    return rows.map((row) => ({
      ...row.get({ plain: true }),
      trainingLevelIds: levelIdsByPackage.get(row.id) ?? [],
    }));
  }

  async getTrainingPackagesByIds(packageIds: number[]) {
    const unique = [...new Set(packageIds.filter((id) => Number.isInteger(id) && id > 0))];
    if (!unique.length) return [];
    const rows = await this.packages.findAll({
      where: { id: { [Op.in]: unique } } as any,
      order: [['packageOrder', 'ASC']],
    } as any);
    if (!rows.length) return [];
    const mappingRows = await this.packageLevels.findByPackages(
      rows.map((row) => row.id),
    );
    const levelIdsByPackage = new Map<number, number[]>();
    for (const row of mappingRows) {
      const list = levelIdsByPackage.get(row.packageId) ?? [];
      list.push(row.trainingLevelId);
      levelIdsByPackage.set(row.packageId, list);
    }
    return rows.map((row) => ({
      ...row.get({ plain: true }),
      trainingLevelIds: levelIdsByPackage.get(row.id) ?? [],
    }));
  }
}
