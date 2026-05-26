import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { Stream } from "../persistence/stream.model";

@Injectable()
export class StreamRepository extends BaseRepository<Stream, number> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(Stream, s);
  }

  async findAllForProgram(programId: number): Promise<Stream[]> {
    return this.findAll({
      where: { programId } as any,
      order: [
        ["displayOrder", "ASC"],
        ["id", "ASC"],
      ],
    } as any);
  }

  async findByIds(ids: number[]): Promise<Stream[]> {
    if (!ids.length) return [];
    return this.findAll({
      where: { id: { [Op.in]: ids } } as any,
      order: [
        ["displayOrder", "ASC"],
        ["id", "ASC"],
      ],
    } as any);
  }

  async exists(id: number): Promise<boolean> {
    return (await this.findById(id)) != null;
  }

  async findIdsByProgramId(programId: number): Promise<number[]> {
    const rows = await this.findAll({
      where: { programId } as any,
      attributes: ["id"],
    } as any);
    return rows.map((r) => r.id);
  }

  /**
   * Bulk-import lookup: (programId, streamName) → {id, programId, name}.
   * **Case-insensitive** on `name` — the CSV may say `REGULAR` while the DB
   * holds `Regular`. We fetch by programId only and match names in JS by
   * lowercase, then return the row's canonical name.
   */
  async findByProgramIdsAndNames(
    items: Array<{ programId: number; name: string }>,
  ): Promise<Array<{ id: number; programId: number; name: string }>> {
    if (!items.length) return [];
    const programIds = Array.from(new Set(items.map((i) => i.programId)));
    const rows = await this.findAll({
      where: { programId: { [Op.in]: programIds } } as any,
      attributes: ["id", "programId", "name"],
    } as any);
    const wanted = new Set(
      items.map((i) => `${i.programId}|${i.name.toLowerCase()}`),
    );
    return rows
      .filter(
        (r) =>
          r.programId != null &&
          wanted.has(`${r.programId}|${(r.name || "").toLowerCase()}`),
      )
      .map((r) => ({
        id: r.id,
        programId: r.programId as number,
        name: r.name,
      }));
  }
}
