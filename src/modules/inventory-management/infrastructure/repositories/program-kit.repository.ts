import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { ProgramKit } from "../persistence/program-kit.model";

@Injectable()
export class ProgramKitRepository extends BaseRepository<ProgramKit, number> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(ProgramKit, s);
  }

  async findByProgramId(programId: number): Promise<ProgramKit[]> {
    return this.findAll({
      where: { programId } as any,
      order: [["id", "ASC"]],
    } as any);
  }

  async findActiveProgramKits(programId: number): Promise<ProgramKit[]> {
    return this.findAll({
      where: { programId, isActive: true } as any,
      order: [["id", "ASC"]],
    } as any);
  }

  async findByIdAndProgram(
    id: number,
    programId: number,
  ): Promise<ProgramKit | null> {
    return this.findOne({ id, programId } as any);
  }

  async findByProgramIdAndItemId(
    programId: number,
    inventoryItemId: number,
  ): Promise<ProgramKit | null> {
    return this.findOne({ programId, inventoryItemId } as any);
  }

  async findByIds(ids: number[]): Promise<ProgramKit[]> {
    if (!ids.length) return [];
    return this.findAll({ where: { id: { [Op.in]: ids } } as any } as any);
  }

  async findByIdsAndProgramActive(
    ids: number[],
    programId: number,
  ): Promise<ProgramKit[]> {
    if (!ids.length) return [];
    return this.findAll({
      where: { id: { [Op.in]: ids }, programId, isActive: true } as any,
    } as any);
  }

  async findIdsByProgramId(programId: number): Promise<number[]> {
    const rows = await this.findAll({
      where: { programId } as any,
      attributes: ["id"],
    } as any);
    return rows.map((r) => r.id);
  }

  async findIdsByItemId(inventoryItemId: number): Promise<number[]> {
    // One row per program that kits this item — bounded by program count.
    const rows = await this.findAll({
      where: { inventoryItemId } as any,
      attributes: ["id"],
      limit: 500,
    } as any);
    return rows.map((r) => r.id);
  }

  async updateProgramKit(
    id: number,
    patch: Record<string, unknown>,
    t: Transaction,
  ): Promise<void> {
    await this.update({ id } as any, patch as any, { transaction: t });
  }

  async deleteByIds(ids: number[], t: Transaction): Promise<void> {
    if (!ids.length) return;
    await this.destroy({ id: { [Op.in]: ids } } as any, { transaction: t });
  }

  async findActiveProgramKitsWithItem(
    programIds: number[],
  ): Promise<ProgramKit[]> {
    if (!programIds.length) return [];
    return this.findAll({
      where: { programId: { [Op.in]: programIds }, isActive: true } as any,
      include: [{ association: "inventoryItem" }],
      order: [
        ["programId", "ASC"],
        ["id", "ASC"],
      ],
    } as any);
  }

  async findByProgramIdsActive(programIds: number[]): Promise<ProgramKit[]> {
    if (!programIds.length) return [];
    return this.findAll({
      where: { programId: { [Op.in]: programIds }, isActive: true } as any,
    } as any);
  }

  async deleteByItemId(
    inventoryItemId: number,
    options?: { transaction?: Transaction },
  ): Promise<void> {
    await this.destroy({ inventoryItemId } as any, options);
  }
}
