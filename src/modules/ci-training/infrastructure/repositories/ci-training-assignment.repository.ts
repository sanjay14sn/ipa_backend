import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { CITrainingAssignment } from "../persistence/ci-training-assignment.model";

@Injectable()
export class CITrainingAssignmentRepository extends BaseRepository<
  CITrainingAssignment,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(CITrainingAssignment, s);
  }

  findByIdForUpdate(id: number, t: Transaction) {
    return this.findById(id, { lock: Transaction.LOCK.UPDATE, transaction: t });
  }

  async clearOpenAssignmentsForTraining(trainingId: number) {
    await this.update(
      {
        trainingId,
        status: { [Op.in]: ["WAITING", "ASSIGNED"] },
      } as any,
      { status: "CANCELLED", updatedBy: null } as any,
    );
  }

  async clearOpenAssignmentsForTrainings(
    trainingIds: number[],
    updatedBy: number | null,
    t?: Transaction,
  ) {
    if (!trainingIds.length) return;
    await this.update(
      {
        trainingId: { [Op.in]: trainingIds },
        status: { [Op.in]: ["WAITING", "ASSIGNED"] },
      } as any,
      { status: "CANCELLED", updatedBy } as any,
      { transaction: t },
    );
  }

  findOpenByTraining(trainingId: number) {
    return this.findOne(
      {
        trainingId,
        status: { [Op.in]: ["WAITING", "ASSIGNED"] },
      } as any,
      { order: [["id", "DESC"]] } as any,
    );
  }

  findLatestByTraining(trainingId: number) {
    return this.findOne(
      { trainingId } as any,
      { order: [["id", "DESC"]] } as any,
    );
  }

  findWaitingByRegionAndLevel(region: string, trainingLevelId: number) {
    return this.findAll({
      where: {
        region: { [Op.iLike]: region },
        trainingLevelId,
        status: "WAITING",
      } as any,
      order: [["id", "ASC"]],
    } as any);
  }

  findUpcomingAssignmentsForInstructor(instructorId: number, day: string) {
    return this.findAll({
      where: {
        instructorId,
        status: "ASSIGNED",
      } as any,
      include: [
        {
          association: "session",
          required: true,
          where: {
            sessionDate: { [Op.gte]: day },
          },
          include: [
            {
              association: "trainingLevel",
              attributes: ["id", "name", "code"],
              required: false,
            },
          ],
        },
      ],
      order: [["id", "ASC"]],
    } as any);
  }

  listByInstructor(instructorId: number) {
    return this.findAll({
      where: { instructorId } as any,
      // The session date lives on the session, not the assignment — the
      // progress view needs it (assignedAt is bookkeeping, not the session).
      include: [
        {
          association: "session",
          attributes: ["id", "sessionDate"],
          required: false,
        },
      ],
      order: [["id", "ASC"]],
    } as any);
  }

  listBySession(sessionId: number) {
    return this.findAll({
      where: { sessionId } as any,
      order: [["id", "ASC"]],
    } as any);
  }

  listWaitingByRegionAndLevel(filter: {
    region?: string;
    trainingLevelId?: number;
  }) {
    const where: Record<string, unknown> = { status: "WAITING" };
    if (filter.region) where.region = { [Op.iLike]: filter.region };
    if (filter.trainingLevelId) where.trainingLevelId = filter.trainingLevelId;

    return this.findAll({
      where: where as any,
      order: [["id", "ASC"]],
    } as any);
  }
}
