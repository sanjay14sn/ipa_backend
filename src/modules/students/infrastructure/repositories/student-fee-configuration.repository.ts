import { Inject, Injectable } from "@nestjs/common";
import { Op } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { StudentFeeConfiguration } from "../persistence/student-fee-configuration.model";

@Injectable()
export class StudentFeeConfigurationRepository extends BaseRepository<
  StudentFeeConfiguration,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: any) {
    super(StudentFeeConfiguration, sequelize);
  }

  findByStudentId(studentId: number) {
    return this.findOne({ studentId } as any);
  }

  findByStudentIds(studentIds: number[]) {
    if (studentIds.length === 0) return Promise.resolve([]);
    return this.findAll({
      where: { studentId: { [Op.in]: studentIds } } as any,
    });
  }
}
