import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { Program } from "@academic-catalog/infrastructure/persistence/program.model";

@Injectable()
export class ProgramReadRepository {
  constructor(@Inject("SEQUELIZE") private readonly _sequelize: Sequelize) {}

  async findByIds(ids: number[]): Promise<Program[]> {
    if (!ids.length) return [];
    return Program.findAll({
      where: { id: { [Op.in]: ids } } as any,
    } as any);
  }
}
