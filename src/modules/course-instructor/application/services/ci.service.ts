import { Injectable } from '@nestjs/common';
import { Op } from '@sequelize/core';
import { CourseInstructorRepository } from '../../infrastructure/repositories/course-instructor.repository';
import { CITrainingRepository } from '../../infrastructure/repositories/ci-training.repository';
import { CITrainingFeeRepository } from '../../infrastructure/repositories/ci-training-fee.repository';
import { CILevelGraduationRepository } from '../../infrastructure/repositories/ci-level-graduation.repository';
import { TrainingCurriculumService } from '../../../ci-training-curriculum/application/services/training-curriculum.service';
import { CITrainingLevelLevelRepository } from '../../../ci-training-curriculum/infrastructure/repositories/ci-training-level-level.repository';
import { CiStatus } from '../../../../shared-kernel/enums/domain.enums';
import { ErrorException } from '../../../../shared-kernel/errors/error-exception';
import { CITraining } from '../../infrastructure/persistence/ci-training.model';
import { CourseInstructorMapper } from '../../infrastructure/mappers/course-instructor.mapper';
import { CourseInstructor } from '../../infrastructure/persistence/course-instructor.model';
import { PaginationService } from '../../../../shared-kernel/pagination/pagination.service';
import { ListQueryDto } from '../../../../shared-kernel/pagination/pagination.dto';

@Injectable()
export class CIService {
  constructor(
    private readonly ciRepo: CourseInstructorRepository,
    private readonly trainingRepo: CITrainingRepository,
    private readonly feeRepo: CITrainingFeeRepository,
    private readonly graduationRepo: CILevelGraduationRepository,
    private readonly curriculum: TrainingCurriculumService,
    private readonly trainingLevelLevelRepo: CITrainingLevelLevelRepository,
    private readonly pagination: PaginationService,
  ) {}

  private isCurrentlyValid(
    ci: Pick<CourseInstructor, 'status' | 'expiryDate' | 'validFrom'>,
    today = new Date(),
  ) {
    if (
      ci.status === CiStatus.Pending ||
      ci.status === CiStatus.Rejected ||
      ci.status === CiStatus.Inactive
    ) {
      return false;
    }
    const day = today.toISOString().slice(0, 10);
    if (ci.validFrom && ci.validFrom > day) return false;
    if (ci.expiryDate && ci.expiryDate < day) return false;
    return true;
  }

  findById(id: number) {
    return this.ciRepo.findById(id);
  }

  /** First training row that is active and not completed (current step). */
  async getActiveTrainingLevel(ciId: number) {
    const row = await this.trainingRepo.findOne({
      instructorId: ciId,
      isActive: true,
      isCompleted: false,
    } as any);
    if (!row) return null;
    return this.curriculum.findTrainingLevelById(row.trainingLevelId);
  }

  async getInstructorIdForTrainingIds(trainingIds: number[]): Promise<number | null> {
    if (!trainingIds.length) return null;
    const t = await this.trainingRepo.findById(trainingIds[0]);
    return t?.instructorId ?? null;
  }

  async createApplication(input: {
    franchiseId: string;
    franchiseeId: number;
    programId: number;
      name: string;
      dob: string;
      phone: string;
      email: string;
      address: string;
      city: string;
      bloodGroup: string;
      education: string;
      occupation: string;
      reference: string;
  }) {
    const code = `CI-${Date.now()}`;
    return this.ciRepo.create({
      instructorCode: code,
      franchiseId: input.franchiseId,
      programId: input.programId,
      name: input.name,
      dob: input.dob,
      phone: input.phone ?? null,
      email: input.email,
      address: input.address,
      city: input.city,
      bloodGroup: input.bloodGroup,
      education: input.education,
      occupation: input.occupation,
      reference: input.reference,
      validFrom: null,
      expiryDate: null,
      status: CiStatus.Pending,
      createdBy: input.franchiseeId,
    } as any);
  }

  async adminApprove(
    id: number,
    adminId: number,
    validity: { validFrom: string; validUntil: string },
  ) {
    const ci = await this.ciRepo.findById(id);
    if (!ci) throw new ErrorException('NOT_FOUND', 'Course instructor not found');
    const levels = await this.curriculum.findByProgram(ci.programId);
    if (validity.validUntil < validity.validFrom) {
      throw new ErrorException(
        'BAD_REQUEST',
        'validUntil must be on or after validFrom',
      );
    }
    const next = CourseInstructorMapper.toDomain(ci).finalizePendingApproval(
      adminId,
      !levels.length,
    );
    await this.ciRepo.update(
      { id } as any,
      {
        ...next.toStatusPatch(),
        validFrom: validity.validFrom,
        expiryDate: validity.validUntil,
      } as any,
    );
    return this.ciRepo.findById(id);
  }

  /** After approval: create training rows and move CI to Payment. */
  async adminScheduleTraining(ciId: number, adminId: number) {
    const ci = await this.ciRepo.findById(ciId);
    if (!ci) throw new ErrorException('NOT_FOUND', 'Course instructor not found');
    const levels = await this.curriculum.findByProgram(ci.programId);
    if (!levels.length) throw new ErrorException('BAD_REQUEST', 'No training levels');
    const trainingRows = levels.map((tl, idx) => ({
      instructorId: ciId,
      trainingLevelId: tl.id,
      displayOrder: idx + 1,
      amount: tl.fee,
      paid: false,
      isActive: false,
      isCompleted: false,
    }));
    await this.trainingRepo.bulkCreateRows(trainingRows as any);
    const next = CourseInstructorMapper.toDomain(ci).scheduleTrainingPayment(adminId);
    await this.ciRepo.update({ id: ciId } as any, next.toStatusPatch() as any);
    return this.ciRepo.findById(ciId);
  }

  async adminReject(id: number, adminId: number) {
    const ci = await this.ciRepo.findById(id);
    if (!ci) throw new ErrorException('NOT_FOUND');
    const next = CourseInstructorMapper.toDomain(ci).reject(adminId);
    await this.ciRepo.update({ id } as any, next.toStatusPatch() as any);
    return this.ciRepo.findById(id);
  }

  /**
   * Payment verify hook: mark trainings paid, ledger rows, activate next eligible training.
   */
  async onTrainingPaymentVerified(
    paymentId: number,
    trainingIds: number[],
  ): Promise<{ instructorId: number | null }> {
    if (!trainingIds?.length) return { instructorId: null };
    await this.trainingRepo.update(
      { id: { [Op.in]: trainingIds } } as any,
      { paid: true } as any,
    );
    const first = await this.trainingRepo.findById(trainingIds[0]);
    if (!first) return { instructorId: null };
    const instructorId = first.instructorId;

    const all = await this.trainingRepo.findAll({
      where: { instructorId } as any,
      order: [['displayOrder', 'ASC']],
    } as any);

    const next = all.find((t: CITraining) => t.paid && !t.isCompleted);
    await this.trainingRepo.setActiveTrainingForInstructor(
      instructorId,
      next ? next.id : null,
    );

    const paidTrainings = await this.trainingRepo.findAll({
      where: { id: { [Op.in]: trainingIds } } as any,
    } as any);
    await this.feeRepo.bulkCreateFees(
      paidTrainings.map((tr) => ({
        ciTrainingId: tr.id,
        franchiseePaymentId: paymentId,
        amount: tr.amount,
        paidAt: new Date(),
      })) as any,
    );

    const ci = await this.ciRepo.findById(instructorId);
    if (ci?.status === CiStatus.Payment) {
      const next = CourseInstructorMapper.toDomain(ci).enterTraining();
      await this.ciRepo.update({ id: instructorId } as any, next.toStatusPatch() as any);
    }

    return { instructorId };
  }

  async completeTraining(trainingId: number, marks?: number) {
    const row = await this.trainingRepo.findById(trainingId);
    if (!row) throw new ErrorException('NOT_FOUND');
    if (!row.paid) throw new ErrorException('INVALID_STATE', 'Training not paid');
    await this.trainingRepo.update({ id: trainingId } as any, {
      isCompleted: true,
      isActive: false,
      marks: marks ?? row.marks,
    } as any);

    const all = await this.trainingRepo.findAll({
      where: { instructorId: row.instructorId } as any,
      order: [['displayOrder', 'ASC']],
    } as any);
    const next = all.find(
      (t: CITraining) => t.paid && !t.isCompleted,
    );
    if (next) {
      await this.trainingRepo.update({ id: next.id } as any, { isActive: true } as any);
    } else {
      const paid = await this.trainingRepo.findAll({
        where: { instructorId: row.instructorId, paid: true } as any,
        order: [['displayOrder', 'ASC']],
      } as any);
      const allPaidComplete =
        paid.length > 0 && paid.every((t: CITraining) => t.isCompleted);
      if (allPaidComplete) {
        const ciRow = await this.ciRepo.findById(row.instructorId);
        if (ciRow) {
          const next = CourseInstructorMapper.toDomain(ciRow).activate();
          await this.ciRepo.update({ id: row.instructorId } as any, next.toStatusPatch() as any);
        }
      }
    }
    return this.trainingRepo.findById(trainingId);
  }

  listForFranchise(franchiseId: string, query: ListQueryDto = {}) {
    const extraWhere: Record<string, unknown> = {};
    if (query.status != null && query.status !== '') {
      extraWhere.status = query.status;
    }
    return this.pagination.paginateWithQuery<CourseInstructor>(CourseInstructor, query, {
      staticWhere: { franchiseId },
      extraWhere,
      searchFields: ['name', 'email', 'phone'],
      defaultSortField: 'id',
    });
  }

  listAllForAdmin(query: ListQueryDto = {}) {
    const extraWhere: Record<string, unknown> = {};
    if (query.status != null && query.status !== '') {
      extraWhere.status = query.status;
    }
    const staticWhere: Record<string, unknown> = {};
    const fid = query.franchiseId?.trim();
    if (fid) {
      staticWhere.franchiseId = fid;
    }
    return this.pagination.paginateWithQuery<CourseInstructor>(CourseInstructor, query, {
      staticWhere,
      extraWhere,
      searchFields: ['name', 'email', 'phone'],
      defaultSortField: 'id',
    });
  }

  /** Next paid, incomplete training row for admin “complete training” UI. */
  async findNextCompletableTrainingId(instructorId: number) {
    const row = await this.trainingRepo.findOne(
      {
        instructorId,
        paid: true,
        isCompleted: false,
      } as any,
      { order: [['displayOrder', 'ASC']] } as any,
    );
    return row?.id ?? null;
  }

  async listEligibleForCertificate(franchiseId: string, levelIds: number[]) {
    const uniqueLevelIds = [...new Set(levelIds.filter((id) => Number.isInteger(id) && id > 0))];
    if (!uniqueLevelIds.length) return [];

    const candidateRows = await this.ciRepo.findAll({
      where: {
        franchiseId,
        status: {
          [Op.in]: [
            CiStatus.Approved,
            CiStatus.Payment,
            CiStatus.Training,
            CiStatus.Active,
          ],
        },
      } as any,
      order: [['name', 'ASC']],
    } as any);

    if (!candidateRows.length) return [];

    const trainings = await this.trainingLevelLevelRepo.findAll({
      where: { levelId: { [Op.in]: uniqueLevelIds } } as any,
    } as any);
    const trainingLevelIdsByLevelId = new Map<number, Set<number>>();
    for (const row of trainings) {
      const list = trainingLevelIdsByLevelId.get(row.levelId) ?? new Set<number>();
      list.add(row.trainingLevelId);
      trainingLevelIdsByLevelId.set(row.levelId, list);
    }

    if (uniqueLevelIds.some((id) => !trainingLevelIdsByLevelId.get(id)?.size)) {
      return [];
    }

    const graduations = await this.graduationRepo.findAll({
      where: {
        instructorId: { [Op.in]: candidateRows.map((ci) => ci.id) },
      } as any,
    } as any);

    const completedByInstructor = new Map<number, Set<number>>();
    for (const row of graduations) {
      const set = completedByInstructor.get(row.instructorId) ?? new Set<number>();
      set.add(row.trainingLevelId);
      completedByInstructor.set(row.instructorId, set);
    }

    return candidateRows.filter((ci) => {
      if (!this.isCurrentlyValid(ci)) return false;
      const completed = completedByInstructor.get(ci.id) ?? new Set<number>();
      return uniqueLevelIds.every((levelId) => {
        const required = trainingLevelIdsByLevelId.get(levelId);
        if (!required || required.size === 0) return false;
        for (const trainingLevelId of required) {
          if (completed.has(trainingLevelId)) return true;
        }
        return false;
      });
    });
  }
}
