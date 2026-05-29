import { Injectable } from "@nestjs/common";
import { Op } from "@sequelize/core";
import { StudentRepository } from "../../infrastructure/repositories/student.repository";
import {
  IStudentsReadFacade,
  StudentView,
} from "../../domain/interfaces/students-read.facade.interface";
import { Student } from "../../infrastructure/persistence/student.model";

@Injectable()
export class StudentsReadFacade implements IStudentsReadFacade {
  constructor(private readonly repo: StudentRepository) {}

  async findById(id: number): Promise<StudentView | null> {
    const row = await this.repo.findById(id);
    return row ? this.toView(row) : null;
  }

  async findByIdForFranchise(
    id: number,
    franchiseId: string,
  ): Promise<StudentView | null> {
    const row = await this.repo.findOne({ id, franchiseId } as any);
    return row ? this.toView(row) : null;
  }

  async findManyByIdForFranchise(
    ids: number[],
    franchiseId: string,
  ): Promise<StudentView[]> {
    if (!ids.length) return [];
    const rows = await this.repo.findAll({
      where: { id: { [Op.in]: ids }, franchiseId } as any,
    });
    return rows.map((r) => this.toView(r));
  }

  getCertificateCompletionWindows(studentIds: number[], franchiseId: string) {
    return this.repo.getCertificateCompletionWindows(studentIds, franchiseId);
  }

  async listByProgramAndLevel(
    franchiseId: string,
    programId: number,
    levelId: number,
  ): Promise<StudentView[]> {
    const rows = await this.repo.findAll({
      where: { franchiseId, programId, levelId, status: "active" } as any,
    });
    return rows.map((r) => this.toView(r));
  }

  private toView(row: Student): StudentView {
    return {
      id: row.id,
      franchiseId: row.franchiseId,
      programId: row.programId,
      levelId: row.levelId,
      name: row.name,
      rollNo: row.rollNo,
      email: row.email ?? null,
      status: row.status,
    };
  }
}
