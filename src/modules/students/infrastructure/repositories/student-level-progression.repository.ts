import { Inject, Injectable } from '@nestjs/common';
import { Op, Sequelize } from '@sequelize/core';
import { BaseRepository } from '../../../../shared-kernel/repository/base.repository';
import {
  StudentLevelProgression,
  StudentLevelProgressionStatus,
  CertificateStatus,
} from '../persistence/student-level-progression.model';
import { Student } from '../persistence/student.model';
import { PaginationService } from '../../../../shared-kernel/pagination/pagination.service';
import { ListQueryDto } from '../../../../shared-kernel/pagination/pagination.dto';

@Injectable()
export class StudentLevelProgressionRepository extends BaseRepository<
  StudentLevelProgression,
  number
> {
  constructor(
    @Inject('SEQUELIZE') s: Sequelize,
    private readonly pagination: PaginationService,
  ) {
    super(StudentLevelProgression, s);
  }

  async findByStudentAndLevel(
    studentId: number,
    levelId: number,
  ): Promise<StudentLevelProgression | null> {
    return this.findOne({ studentId, levelId } as any);
  }

  async findAllByStudent(studentId: number): Promise<StudentLevelProgression[]> {
    return this.findAll({ where: { studentId } as any } as any);
  }

  /** Returns a map of studentId → progression row for a list of (studentId, levelId) pairs. */
  async findByStudentLevelPairs(
    pairs: Array<{ studentId: number; levelId: number }>,
  ): Promise<Map<number, StudentLevelProgression>> {
    if (!pairs.length) return new Map();
    const studentIds = pairs.map((p) => p.studentId);
    const levelIds = [...new Set(pairs.map((p) => p.levelId))];
    const rows = (await StudentLevelProgression.findAll({
      where: {
        studentId: { [Op.in]: studentIds },
        levelId: { [Op.in]: levelIds },
      } as any,
    } as any)) as StudentLevelProgression[];
    const map = new Map<number, StudentLevelProgression>();
    for (const row of rows) {
      const match = pairs.find(
        (p) => p.studentId === row.studentId && p.levelId === row.levelId,
      );
      if (match) map.set(row.studentId, row);
    }
    return map;
  }

  async setMaterialsOrdered(studentIds: number[], levelIds: number[]): Promise<void> {
    if (!studentIds.length) return;
    await StudentLevelProgression.update(
      { materialsOrdered: true, materialsOrderedAt: new Date() } as any,
      {
        where: {
          studentId: { [Op.in]: studentIds },
          levelId: { [Op.in]: levelIds },
        } as any,
      },
    );
  }

  async updateStatus(
    id: number,
    status: StudentLevelProgressionStatus,
    extra: Partial<Pick<StudentLevelProgression, 'marks' | 'theoryMarks' | 'completedAt' | 'updatedBy'>>,
  ): Promise<void> {
    await StudentLevelProgression.update(
      { status, ...extra } as any,
      { where: { id } as any },
    );
  }

  // ── Certificate methods ─────────────────────────────────────────────────────

  /**
   * Set certificateStatus = PENDING and enter marks for a batch of students.
   * Matches existing SLP rows by (studentId, levelId).
   */
  async bulkSetCertificatePending(
    entries: Array<{
      studentId: number;
      levelId: number;
      instructorId: number;
      marksObtained: number | null;
      totalMarks: number | null;
      updatedBy: number;
    }>,
  ): Promise<void> {
    if (!entries.length) return;
    await this.sequelize.transaction(async (transaction) => {
      for (const entry of entries) {
        const [affected] = await StudentLevelProgression.update(
          {
            certificateStatus: 'PENDING',
            certificateRequestDate: new Date(),
            marks: entry.marksObtained ?? null,
            totalMarks: entry.totalMarks ?? null,
            instructorId: entry.instructorId,
            updatedBy: entry.updatedBy,
          } as any,
          {
            where: { studentId: entry.studentId, levelId: entry.levelId } as any,
            transaction,
          },
        ) as unknown as [number];
        if (!affected) {
          throw new Error(
            `No progression row found for student ${entry.studentId} at level ${entry.levelId}`,
          );
        }
      }
    });
  }

  async setCertificateIssued(
    id: number,
    pdfPath: string,
    adminId: number,
  ): Promise<void> {
    await StudentLevelProgression.update(
      {
        certificateStatus: 'ISSUED',
        certificateIssuedAt: new Date(),
        certificatePdfPath: pdfPath,
        updatedBy: adminId,
      } as any,
      { where: { id } as any },
    );
  }

  async setCertificateRejected(
    id: number,
    reason: string,
    adminId: number,
  ): Promise<void> {
    await StudentLevelProgression.update(
      {
        certificateStatus: 'REJECTED',
        rejectionReason: reason,
        updatedBy: adminId,
      } as any,
      { where: { id } as any },
    );
  }

  /** List certificate-related SLP rows for a franchise (joins through students). */
  async listCertificatesForFranchise(franchiseId: string, query: ListQueryDto) {
    const studentIds = await this.studentIdsForFranchise(franchiseId);
    if (!studentIds.length) return this.emptyPage(query);

    const extraWhere: Record<string, unknown> = {
      studentId: { [Op.in]: studentIds },
      certificateStatus: { [Op.ne]: 'NONE' },
    };
    if ((query as any).status) {
      extraWhere.certificateStatus = (query as any).status;
    }

    return this.pagination.paginateWithQuery<StudentLevelProgression>(
      StudentLevelProgression,
      query,
      {
        extraWhere,
        searchFields: [],
        defaultSortField: 'id',
      },
    );
  }

  /** List certificate-related SLP rows for a specific student in a franchise. */
  async listCertificatesForStudent(
    studentId: number,
    franchiseId: string,
    query: ListQueryDto,
  ) {
    const studentIds = await this.studentIdsForFranchise(franchiseId);
    if (!studentIds.includes(studentId)) return this.emptyPage(query);

    return this.pagination.paginateWithQuery<StudentLevelProgression>(
      StudentLevelProgression,
      query,
      {
        staticWhere: { studentId },
        extraWhere: { certificateStatus: { [Op.ne]: 'NONE' } },
        searchFields: [],
        defaultSortField: 'id',
      },
    );
  }

  /** List all certificate-related SLP rows for admin. */
  async listCertificatesForAdmin(query: ListQueryDto) {
    const extraWhere: Record<string, unknown> = {
      certificateStatus: { [Op.ne]: 'NONE' },
    };
    if ((query as any).status) extraWhere.certificateStatus = (query as any).status;

    return this.pagination.paginateWithQuery<StudentLevelProgression>(
      StudentLevelProgression,
      query,
      {
        extraWhere,
        searchFields: [],
        defaultSortField: 'id',
      },
    );
  }

  private async studentIdsForFranchise(franchiseId: string): Promise<number[]> {
    const students = (await Student.findAll({
      where: { franchiseId } as any,
      attributes: ['id'],
    } as any)) as Student[];
    return students.map((s) => s.id);
  }

  private emptyPage(query: ListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    return Promise.resolve({ rows: [], total: 0, page, limit });
  }
}
