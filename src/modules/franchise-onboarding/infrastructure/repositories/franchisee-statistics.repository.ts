import { Injectable } from "@nestjs/common";
import { Op } from "@sequelize/core";
import { CiStatus } from "@shared/enums/domain.enums";
import { Student } from "@students/infrastructure/persistence/student.model";
import { StudentLevelProgression } from "@students/infrastructure/persistence/student-level-progression.model";
import { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";
import { OrderRecord } from "@order-management/infrastructure/persistence/order.model";

@Injectable()
export class FranchiseeStatisticsRepository {
  async getStats(franchiseId: string) {
    const [
      studentTotal,
      ciTotal,
      ciPending,
      orderTotal,
      certTotal,
      certPending,
    ] = await Promise.all([
      Student.count({ where: { franchiseId } as any }),
      CourseInstructor.count({ where: { franchiseId } as any }),
      CourseInstructor.count({
        where: { franchiseId, status: CiStatus.Pending } as any,
      }),
      OrderRecord.count({ where: { franchiseId } as any }),
      StudentLevelProgression.count({
        include: [
          { model: Student, where: { franchiseId } as any, required: true },
        ],
        where: { certificateStatus: { [Op.ne]: "NONE" } } as any,
      }),
      StudentLevelProgression.count({
        include: [
          { model: Student, where: { franchiseId } as any, required: true },
        ],
        where: { certificateStatus: "PENDING" } as any,
      }),
    ]);

    return {
      studentTotal,
      ciTotal,
      ciPending,
      orderTotal,
      certTotal,
      certPending,
    };
  }
}
