import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { Program } from "../persistence/program.model";

@Injectable()
export class ProgramRepository extends BaseRepository<Program, number> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(Program, s);
  }

  async exists(id: number): Promise<boolean> {
    return (await this.findById(id)) != null;
  }

  async findByIds(ids: number[]): Promise<Program[]> {
    if (!ids.length) return [];
    return this.findAll({ where: { id: { [Op.in]: ids } } as any } as any);
  }

  async findByNames(names: string[]): Promise<Program[]> {
    if (!names.length) return [];
    return this.findAll({
      where: { name: { [Op.in]: names } } as any,
      attributes: ["id", "name"],
    } as any);
  }

  async findByName(
    name: string,
    excludeId?: number,
  ): Promise<Program | null> {
    const where: Record<string, unknown> = { name };
    if (excludeId != null) where.id = { [Op.ne]: excludeId };
    return this.findOne(where as any, { attributes: ["id", "name"] } as any);
  }
}
