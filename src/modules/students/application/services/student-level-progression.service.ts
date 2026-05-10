// ipa-new/src/modules/students/application/services/student-level-progression.service.ts
import { Injectable } from '@nestjs/common';
import { ErrorException } from '@shared/errors/error-exception';
import { StudentLevelProgressionRepository } from '../../infrastructure/repositories/student-level-progression.repository';
import { StudentLevelProgressionStatus } from '../../infrastructure/persistence/student-level-progression.model';

@Injectable()
export class StudentLevelProgressionService {
  constructor(private readonly repo: StudentLevelProgressionRepository) {}

  listByStudent(studentId: number) {
    return this.repo.findAllByStudent(studentId);
  }

  async getCurrent(studentId: number, levelId: number) {
    return this.repo.findByStudentAndLevel(studentId, levelId);
  }

  async createForLevel(
    studentId: number,
    levelId: number,
    createdBy: number,
  ) {
    const existing = await this.repo.findByStudentAndLevel(studentId, levelId);
    if (existing) return existing;
    return this.repo.create({
      studentId,
      levelId,
      status: 'ENROLLED',
      marks: null,
      theoryMarks: null,
      materialsOrdered: false,
      materialsOrderedAt: null,
      completedAt: null,
      certificateIssued: false,
      certificatePdfPath: null,
      certificateIssuedAt: null,
      createdBy,
      updatedBy: null,
    } as any);
  }

  async updateMarksAndStatus(
    progressionId: number,
    dto: {
      status?: StudentLevelProgressionStatus;
      marks?: number | null;
      theoryMarks?: number | null;
      updatedBy: number;
    },
  ) {
    const row = await this.repo.findById(progressionId);
    if (!row) throw new ErrorException('NOT_FOUND', 'Progression not found');

    const newStatus = dto.status ?? (row.status as StudentLevelProgressionStatus);
    const completedAt =
      newStatus === 'COMPLETED' && row.status !== 'COMPLETED'
        ? new Date()
        : row.completedAt;

    await this.repo.updateStatus(progressionId, newStatus, {
      marks: dto.marks !== undefined ? dto.marks : row.marks,
      theoryMarks: dto.theoryMarks !== undefined ? dto.theoryMarks : row.theoryMarks,
      completedAt,
      updatedBy: dto.updatedBy,
    });
    return this.repo.findById(progressionId);
  }

  async setMaterialsOrdered(
    pairs: Array<{ studentId: number; levelId: number }>,
  ) {
    if (!pairs.length) return;
    await this.repo.setMaterialsOrdered(
      pairs.map((p) => p.studentId),
      pairs.map((p) => p.levelId),
    );
  }
}
