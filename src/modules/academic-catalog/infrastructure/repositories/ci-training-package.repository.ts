import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { CITrainingPackage } from "../persistence/ci-training-package.model";

@Injectable()
export class CITrainingPackageRepository extends BaseRepository<
  CITrainingPackage,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(CITrainingPackage, s);
  }

  findByProgram(programId: number) {
    return this.findAll({
      where: { programId } as any,
      order: [
        ["packageOrder", "ASC"],
        ["id", "ASC"],
      ],
    } as any);
  }

  findDuplicateCode(programId: number, code: string, excludeId?: number) {
    const where: Record<string, unknown> = { programId, code };
    if (excludeId != null) where.id = { [Op.ne]: excludeId };
    return this.findOne(where as any);
  }

  findDuplicateOrder(
    programId: number,
    packageOrder: number,
    excludeId?: number,
  ) {
    const where: Record<string, unknown> = { programId, packageOrder };
    if (excludeId != null) where.id = { [Op.ne]: excludeId };
    return this.findOne(where as any);
  }

  findActiveByProgram(programId: number, excludeId?: number) {
    const where: Record<string, unknown> = { programId, isActive: true };
    if (excludeId != null) where.id = { [Op.ne]: excludeId };
    return this.findAll({
      where,
      order: [["packageOrder", "ASC"]],
    } as any);
  }
}
