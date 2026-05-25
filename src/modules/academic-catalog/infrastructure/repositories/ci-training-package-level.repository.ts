import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { CITrainingPackageLevel } from "../persistence/ci-training-package-level.model";

@Injectable()
export class CITrainingPackageLevelRepository extends BaseRepository<
  CITrainingPackageLevel,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(CITrainingPackageLevel, s);
  }

  findByPackage(packageId: number) {
    return this.findAll({
      where: { packageId } as any,
      order: [
        ["displayOrder", "ASC"],
        ["id", "ASC"],
      ],
    } as any);
  }

  findByPackages(packageIds: number[]) {
    if (!packageIds.length) return Promise.resolve([]);
    return this.findAll({
      where: { packageId: { [Op.in]: packageIds } } as any,
      order: [
        ["packageId", "ASC"],
        ["displayOrder", "ASC"],
      ],
    } as any);
  }

  async replacePackageLevels(
    packageId: number,
    rows: Array<{ trainingLevelId: number; displayOrder: number }>,
  ) {
    await this.destroy({ packageId } as any);
    if (!rows.length) return [];
    return this.model.bulkCreate(
      rows.map((row) => ({ ...row, packageId })) as any,
    );
  }
}
