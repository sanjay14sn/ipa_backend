import { Injectable } from "@nestjs/common";
import { Op } from "@sequelize/core";
import { CITrainingLevelRepository } from "../../infrastructure/repositories/ci-training-level.repository";
import { LevelRepository } from "../../infrastructure/repositories/level.repository";
import { ProgramRepository } from "../../infrastructure/repositories/program.repository";
import { ProgramService } from "./program.service";
import { StreamService } from "./stream.service";
import { LevelService } from "./level.service";

@Injectable()
export class AcademicCatalogReadFacade {
  constructor(
    private readonly ciTrainingLevels: CITrainingLevelRepository,
    private readonly levels: LevelRepository,
    private readonly programsService: ProgramService,
    private readonly streamsService: StreamService,
    private readonly levelsService: LevelService,
    // Appended last: 63 specs construct services positionally, so new
    // dependencies go on the end, never inserted.
    private readonly programs: ProgramRepository,
  ) {}

  async findTrainingLevelsByProgram(programId: number) {
    return this.ciTrainingLevels.findAll({
      where: { programId } as any,
      order: [
        ["displayOrder", "ASC"],
        ["id", "ASC"],
      ],
    } as any);
  }

  findTrainingLevelById(id: number) {
    return this.ciTrainingLevels.findById(id);
  }

  async mapStudentLevelsToTrainingLevels(levelIds: number[]) {
    const unique = [
      ...new Set(levelIds.filter((id) => Number.isInteger(id) && id > 0)),
    ];
    if (!unique.length) return new Map<number, number>();
    const rows = await this.levels.findAll({
      where: { id: { [Op.in]: unique } } as any,
      attributes: ["id", "ciTrainingLevelId"],
    } as any);
    const out = new Map<number, number>();
    for (const row of rows as Array<{
      id: number;
      ciTrainingLevelId: number | null;
    }>) {
      if (row.ciTrainingLevelId != null) {
        out.set(row.id, row.ciTrainingLevelId);
      }
    }
    return out;
  }

  findProgramById(id: number) {
    return this.programsService.getProgram(id);
  }

  findStreamsByProgram(programId: number) {
    return this.streamsService.streamsForProgram(programId);
  }

  findLevelById(id: number) {
    return this.levelsService.levelFindById(id);
  }

  async findPassMarksByLevelIds(levelIds: number[]): Promise<Map<number, number>> {
    const unique = [
      ...new Set(levelIds.filter((id) => Number.isInteger(id) && id > 0)),
    ];
    if (!unique.length) return new Map();
    const rows = await this.levels.findByIds(unique);
    return new Map(rows.map((row) => [row.id, row.passMark ?? 0]));
  }

  async findLevelNamesByIds(levelIds: number[]): Promise<Map<number, string>> {
    const unique = [
      ...new Set(levelIds.filter((id) => Number.isInteger(id) && id > 0)),
    ];
    if (!unique.length) return new Map();
    const rows = await this.levels.findByIds(unique);
    return new Map(rows.map((row) => [row.id, row.name ?? ""]));
  }

  findLevelsByStream(streamId: number) {
    return this.levelsService.levelFindByStream(streamId);
  }

  /**
   * Bulk program read. Absorbed from the retired OperationsReadFacade, which was
   * a pass-through wrapper around this context and students — it hid contracting's
   * real dependencies and created a cycle to satisfy them.
   */
  findProgramsByIds(ids: number[]) {
    return this.programs.findByIds([...new Set(ids)]);
  }

  programExists(id: number) {
    return this.programs.exists(id);
  }
}
