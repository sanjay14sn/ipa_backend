import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { CITrainingSession } from "../persistence/ci-training-session.model";

@Injectable()
export class CITrainingSessionRepository extends BaseRepository<
  CITrainingSession,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(CITrainingSession, s);
  }

  findFutureSession(levelId: number, region: string, day: string) {
    return this.findOne(
      {
        trainingLevelId: levelId,
        region: { [Op.iLike]: region },
        sessionDate: { [Op.gte]: day },
        isActive: true,
      } as any,
      {
        order: [
          ["sessionDate", "ASC"],
          ["id", "ASC"],
        ],
      } as any,
    );
  }

  findFutureSessionById(
    id: number,
    levelId: number,
    region: string,
    day: string,
  ) {
    return this.findOne({
      id,
      trainingLevelId: levelId,
      region: { [Op.iLike]: region },
      sessionDate: { [Op.gte]: day },
      isActive: true,
    } as any);
  }

  listSessions(filter: {
    region?: string;
    trainingLevelId?: number;
    fromDate?: string;
    toDate?: string;
    search?: string;
  }) {
    const baseConditions: Record<string, unknown> = {};
    if (filter.region) baseConditions.region = { [Op.iLike]: filter.region };
    if (filter.trainingLevelId)
      baseConditions.trainingLevelId = filter.trainingLevelId;
    if (filter.fromDate || filter.toDate) {
      const range: Record<string, string> = {};
      if (filter.fromDate) range[Op.gte as unknown as string] = filter.fromDate;
      if (filter.toDate) range[Op.lte as unknown as string] = filter.toDate;
      baseConditions.sessionDate = range;
    }

    const search = filter.search?.trim();
    let finalWhere: Record<string, unknown> = baseConditions;

    if (search) {
      const searchOr = {
        [Op.or]: [
          { region: { [Op.iLike]: `%${search}%` } },
          Sequelize.where(
            Sequelize.cast(Sequelize.col("sessionDate"), "TEXT"),
            { [Op.iLike]: `%${search}%` },
          ),
          Sequelize.where(Sequelize.cast(Sequelize.col("id"), "TEXT"), {
            [Op.iLike]: `%${search}%`,
          }),
        ],
      };
      finalWhere = Object.keys(baseConditions).length
        ? { [Op.and]: [baseConditions, searchOr] }
        : searchOr;
    }

    return this.findAll({
      where: finalWhere as any,
      include: [
        {
          association: "trainingLevel",
          attributes: ["id", "name", "code"],
          required: false,
        },
      ],
      order: [
        ["sessionDate", "DESC"],
        ["id", "DESC"],
      ],
    } as any);
  }

  listForFranchisee(
    region: string,
    filter: {
      trainingLevelId?: number;
      trainingLevelIds?: number[];
      fromDate?: string;
      toDate?: string;
    },
  ) {
    const where: Record<string, unknown> = {
      region: { [Op.iLike]: region },
      isActive: true,
      status: "OPEN",
    };

    if (filter.trainingLevelIds?.length) {
      where.trainingLevelId = { [Op.in]: filter.trainingLevelIds };
    } else if (filter.trainingLevelId) {
      where.trainingLevelId = filter.trainingLevelId;
    }

    const today = new Date().toISOString().slice(0, 10);
    const effectiveFrom =
      filter.fromDate && filter.fromDate > today ? filter.fromDate : today;
    const range: Record<string, string> = {
      [Op.gte as unknown as string]: effectiveFrom,
    };
    if (filter.toDate) range[Op.lte as unknown as string] = filter.toDate;
    where.sessionDate = range;

    return this.findAll({
      where: where as any,
      // Same join the admin list carries — the franchisee sessions tab shows
      // the level name, not the raw id.
      include: [
        {
          association: "trainingLevel",
          attributes: ["id", "name", "code"],
          required: false,
        },
      ],
      order: [
        ["sessionDate", "ASC"],
        ["id", "ASC"],
      ],
    } as any);
  }
}
