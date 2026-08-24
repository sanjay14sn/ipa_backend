import { Inject, Injectable } from "@nestjs/common";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import {
  LearningStudentBatch,
  LearningBatchStudent,
} from "../../infrastructure/persistence";

@Injectable()
export class LearningBatchRepository extends BaseRepository<
  LearningStudentBatch,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: any) {
    super(LearningStudentBatch, sequelize);
  }

  findByFranchise(franchiseId: string, activeOnly = false) {
    return LearningStudentBatch.findAll({
      where: {
        franchiseId,
        ...(activeOnly ? { isActive: true } : {}),
      },
      include: [
        {
          association: "members",
          attributes: ["id", "batchId", "studentId"],
          required: false,
        },
      ],
      order: [["name", "ASC"]],
    });
  }

  findByIdForFranchise(id: number, franchiseId: string) {
    return LearningStudentBatch.findOne({
      where: { id, franchiseId },
      include: [
        {
          association: "members",
          attributes: ["id", "batchId", "studentId"],
          required: false,
        },
      ],
    });
  }

  replaceMembers(batchId: number, studentIds: number[]) {
    return this.sequelize.transaction(async (transaction) => {
      await LearningBatchStudent.destroy({
        where: { batchId },
        transaction,
      });
      if (studentIds.length === 0) return [];
      return LearningBatchStudent.bulkCreate(
        studentIds.map((studentId) => ({ batchId, studentId })),
        { transaction },
      );
    });
  }
}
