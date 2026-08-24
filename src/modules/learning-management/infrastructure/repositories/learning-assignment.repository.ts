import { Inject, Injectable } from "@nestjs/common";
import { Op } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import {
  LearningAssignment,
  LearningAssignmentStudent,
} from "../../infrastructure/persistence";

@Injectable()
export class LearningAssignmentRepository extends BaseRepository<
  LearningAssignment,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: any) {
    super(LearningAssignment, sequelize);
  }

  findForFranchise(
    franchiseId: string,
    filters?: {
      status?: string;
      bookId?: number;
      studentId?: number;
      batchId?: number;
    },
  ) {
    const where: Record<string, unknown> = { franchiseId };
    if (filters?.status) where.status = filters.status;
    if (filters?.bookId) where.bookId = filters.bookId;
    if (filters?.batchId) where.batchId = filters.batchId;

    const studentInclude =
      filters?.studentId != null
        ? {
            association: "studentRows" as const,
            attributes: ["id", "studentId", "status", "completedAt"],
            where: { studentId: filters.studentId },
            required: true,
          }
        : {
            association: "studentRows" as const,
            attributes: ["id", "studentId", "status", "completedAt"],
            required: false,
          };

    return LearningAssignment.findAll({
      where,
      include: [studentInclude],
      order: [
        ["assignedDate", "DESC"],
        ["id", "DESC"],
      ],
    });
  }

  findByIdForFranchise(id: number, franchiseId: string) {
    return LearningAssignment.findOne({
      where: { id, franchiseId },
      include: [
        {
          association: "studentRows",
          attributes: ["id", "studentId", "status", "completedAt"],
          required: false,
        },
      ],
    });
  }

  createWithStudents(
    assignment: Partial<LearningAssignment>,
    studentIds: number[],
  ) {
    return this.sequelize.transaction(async (transaction) => {
      const row = await LearningAssignment.create(assignment as any, {
        transaction,
      });
      if (studentIds.length > 0) {
        await LearningAssignmentStudent.bulkCreate(
          studentIds.map((studentId) => ({
            assignmentId: row.id,
            studentId,
            status: "PENDING" as const,
          })),
          { transaction },
        );
      }
      return this.findByIdForFranchise(row.id, row.franchiseId);
    });
  }

  markStudentComplete(assignmentId: number, studentId: number) {
    return LearningAssignmentStudent.update(
      { status: "COMPLETED", completedAt: new Date() },
      { where: { assignmentId, studentId } },
    );
  }

  countActiveForBatch(batchId: number) {
    return LearningAssignment.count({
      where: { batchId, status: { [Op.in]: ["ACTIVE", "COMPLETED"] } },
    });
  }

  findAllForAdmin(filters?: { franchiseId?: string; status?: string }) {
    const where: Record<string, unknown> = {};
    if (filters?.franchiseId) where.franchiseId = filters.franchiseId;
    if (filters?.status) where.status = filters.status;
    return LearningAssignment.findAll({
      where,
      include: [
        {
          association: "studentRows",
          attributes: ["id", "studentId", "status", "completedAt"],
          required: false,
        },
      ],
      order: [["assignedDate", "DESC"]],
    });
  }
}
