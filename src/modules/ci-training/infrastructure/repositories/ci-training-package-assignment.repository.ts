import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { CITrainingPackageAssignment } from "../persistence/ci-training-package-assignment.model";

@Injectable()
export class CITrainingPackageAssignmentRepository extends BaseRepository<
  CITrainingPackageAssignment,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(CITrainingPackageAssignment, s);
  }

  findActiveByInstructor(instructorId: number) {
    return this.findAll({
      where: { instructorId, isActive: true } as any,
      order: [
        ["packageOrder", "ASC"],
        ["id", "ASC"],
      ],
    } as any);
  }

  findAllByInstructor(instructorId: number) {
    return this.findAll({
      where: { instructorId } as any,
      order: [
        ["packageOrder", "ASC"],
        ["id", "ASC"],
      ],
    } as any);
  }

  findByInstructorAndIds(instructorId: number, ids: number[]) {
    if (!ids.length) return Promise.resolve([]);
    return this.findAll({
      where: {
        instructorId,
        id: { [Op.in]: ids },
        isActive: true,
      } as any,
      order: [
        ["packageOrder", "ASC"],
        ["id", "ASC"],
      ],
    } as any);
  }
}
