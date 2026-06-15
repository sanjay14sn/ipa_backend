import { Injectable } from "@nestjs/common";
import { ProgramRepository } from "../../infrastructure/repositories/program.repository";
import { ProgramMapper } from "../../infrastructure/mappers/program.mapper";
import { ProgramEntity } from "../../domain/entities/program.entity";
import type { ProgramProps } from "../../domain/entities/program.entity";
import { ProgramNotFoundError } from "../../academic-catalog.errors";

@Injectable()
export class ProgramService {
  constructor(private readonly programRepo: ProgramRepository) {}

  async listPrograms(): Promise<ProgramProps[]> {
    const rows = await this.programRepo.findAll();
    return rows.map((r) => ProgramMapper.toDomain(r).toProps());
  }

  async getProgram(id: number): Promise<ProgramProps> {
    const row = await this.programRepo.findById(id);
    if (!row) throw new ProgramNotFoundError();
    return ProgramMapper.toDomain(row).toProps();
  }

  /** @deprecated Prefer {@link getProgram} */
  programFindById(id: number): Promise<ProgramProps> {
    return this.getProgram(id);
  }

  async createProgram(
    name: string,
    adminId: number,
    code?: string | null,
  ): Promise<ProgramProps> {
    const entity = ProgramEntity.create(name, adminId, code);
    const row = await this.programRepo.create(
      ProgramMapper.toCreateValues(entity) as any,
    );
    return ProgramMapper.toDomain(row).toProps();
  }

  async updateProgram(
    id: number,
    name: string,
    adminId: number,
  ): Promise<ProgramProps> {
    const row = await this.programRepo.findById(id);
    if (!row) throw new ProgramNotFoundError();
    const entity = ProgramMapper.toDomain(row).rename(name, adminId);
    const [n] = await this.programRepo.update(
      { id } as any,
      ProgramMapper.toUpdateValues(entity) as any,
    );
    if (n === 0) throw new ProgramNotFoundError();
    const updated = await this.programRepo.findById(id);
    if (!updated) throw new ProgramNotFoundError();
    return ProgramMapper.toDomain(updated).toProps();
  }

  async deleteProgram(id: number): Promise<number> {
    const n = await this.programRepo.destroy({ id } as any);
    if (n === 0) throw new ProgramNotFoundError();
    return n;
  }
}
