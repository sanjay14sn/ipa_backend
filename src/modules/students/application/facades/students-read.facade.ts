import { Injectable } from "@nestjs/common";
import { Op } from "@sequelize/core";
import { StudentRepository } from "../../infrastructure/repositories/student.repository";
import { StudentLevelProgressionRepository } from "../../infrastructure/repositories/student-level-progression.repository";
import {
  IStudentsReadFacade,
  StudentDashboardCounts,
  StudentView,
} from "../../domain/interfaces/students-read.facade.interface";
import type { StudentsReader } from "../../index-contracts";
import { Student } from "../../infrastructure/persistence/student.model";

@Injectable()
export class StudentsReadFacade implements IStudentsReadFacade, StudentsReader {
  constructor(
    private readonly repo: StudentRepository,
    private readonly progressions: StudentLevelProgressionRepository,
  ) {}

  async findById(id: number): Promise<StudentView | null> {
    const row = await this.repo.findById(id);
    return row ? this.toView(row) : null;
  }

  /** Franchisee-dashboard counters (students + certificate activity). */
  async getDashboardCounts(
    franchiseId: string,
  ): Promise<StudentDashboardCounts> {
    const [studentTotal, certTotal, certPending] = await Promise.all([
      this.repo.countForFranchise(franchiseId),
      this.progressions.countCertificatesForFranchise(franchiseId),
      this.progressions.countPendingCertificatesForFranchise(franchiseId),
    ]);
    return { studentTotal, certTotal, certPending };
  }

  /** STUDENTS_READER: all students of the franchise, any status. */
  countStudentsForFranchise(franchiseId: string): Promise<number> {
    return this.repo.countForFranchise(franchiseId);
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
