import { Injectable, Inject, forwardRef } from '@nestjs/common';
import { Op } from '@sequelize/core';
import { TransactionService } from '@infra/database/transaction.service';
import { AdminJwtPayload, FranchiseeJwtPayload } from '@infra/auth/auth.types';
import { OrderType, PaymentType } from '@shared/enums/domain.enums';
import {
  CourseInstructorApprovedEvent,
  OrderManagementOrderCancelledEvent,
  PaymentAbandonedEvent,
  PaymentCapturedEvent,
} from '@shared/events/domain-events.classes';
import { ErrorException } from '@shared/errors/error-exception';
import { AcademicCatalogReadFacade } from '@academic-catalog/application/services/academic-catalog-read.facade';
import { BillingCommandFacade } from '@billing/application/facades/billing-command.facade';
import { ContractingReadFacade } from '@contracting/application/services/contracting-read.facade';
import { CourseInstructorReadFacade } from '@course-instructor/application/services/course-instructor-read.facade';
import { CourseInstructorRepository } from '@course-instructor/infrastructure/repositories/course-instructor.repository';
import { FranchiseNetworkReadFacade } from '@franchise-network/application/services/franchise-network-read.facade';
import { CITrainingAssignmentRepository } from '../../infrastructure/repositories/ci-training-assignment.repository';
import { CITrainingReceivableRepository } from '../../infrastructure/repositories/ci-training-installment.repository';
import { CITrainingRepository } from '../../infrastructure/repositories/ci-training.repository';
import type { CITraining } from '../../infrastructure/persistence/ci-training.model';
import type { CITrainingReceivable } from '../../infrastructure/persistence/ci-training-installment.model';
import { CITrainingSessionRepository } from '../../infrastructure/repositories/ci-training-session.repository';
import { CITrainingAssignmentEntity } from '../../domain/entities/ci-training-assignment.entity';

type CIModel = {
  id: number;
  franchiseId: string;
  programId: number;
  status: string;
};

type ReceivableInput = {
  levelFrom: number;
  levelTo: number;
  fee: number;
  label?: string;
};

type TrainingLevelSnapshot = {
  id: number;
  name: string;
  code: string;
  displayOrder: number;
};

@Injectable()
export class CITrainingService {
  constructor(
    private readonly trainings: CITrainingRepository,
    private readonly assignments: CITrainingAssignmentRepository,
    private readonly sessions: CITrainingSessionRepository,
    private readonly receivables: CITrainingReceivableRepository,
    private readonly instructors: CourseInstructorReadFacade,
    private readonly ciRepo: CourseInstructorRepository,
    private readonly catalog: AcademicCatalogReadFacade,
    @Inject(forwardRef(() => ContractingReadFacade))
    private readonly contracting: ContractingReadFacade,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
    private readonly billing: BillingCommandFacade,
    private readonly transactions: TransactionService,
  ) {}

  private day(date: Date = new Date()) {
    return date.toISOString().slice(0, 10);
  }

  private normalizeRegion(region: string) {
    return region.trim().toLowerCase();
  }

  private toTitleCase(str: string) {
    return str.trim().replace(/\b\w/g, (c) => c.toUpperCase());
  }

  private canonicalizeRegion(region: string, admin: AdminJwtPayload) {
    const trimmed = region.trim();
    const adminRegion = admin.state?.trim();
    if (
      adminRegion &&
      this.normalizeRegion(adminRegion) === this.normalizeRegion(trimmed)
    ) {
      return this.toTitleCase(adminRegion);
    }
    return this.toTitleCase(trimmed);
  }

  private assertStaffAdminRegion(admin: AdminJwtPayload, region: string) {
    if (admin.adminRole === 'super') return;
    const adminRegion = admin.state?.trim().toLowerCase();
    if (!adminRegion || adminRegion !== this.normalizeRegion(region)) {
      throw new ErrorException('FORBIDDEN');
    }
  }

  private async getInstructorRegion(ci: CIModel): Promise<string> {
    const franchise = await this.franchiseReads.findById(ci.franchiseId);
    if (!franchise?.state) {
      throw new ErrorException(
        'INVALID_STATE',
        'Instructor franchise region not found',
      );
    }
    return franchise.state;
  }

  private async ensureInstructor(id: number): Promise<CIModel> {
    const ci = await this.instructors.findById(id);
    if (!ci) throw new ErrorException('NOT_FOUND', 'Course instructor not found');
    return ci as unknown as CIModel;
  }

  private async ensureInstructorValid(ci: CIModel) {
    const valid = await this.contracting.isCourseInstructorCurrentlyValid(ci.id);
    if (!valid) {
      throw new ErrorException(
        'INVALID_STATE',
        'CI Agreement must be signed and valid for this action',
      );
    }
  }

  private toTrainingLevelSnapshot(value: unknown): TrainingLevelSnapshot | null {
    if (!value || typeof value !== 'object') return null;
    const record = value as Record<string, unknown>;
    const id = Number(record.id);
    const displayOrder = Number(record.displayOrder);
    if (!Number.isInteger(id) || id <= 0) return null;
    if (!Number.isInteger(displayOrder) || displayOrder <= 0) return null;
    return {
      id,
      name: typeof record.name === 'string' ? record.name : `Level ${displayOrder}`,
      code: typeof record.code === 'string' ? record.code : String(id),
      displayOrder,
    };
  }

  private parseTrainingLevelSnapshots(value: unknown): TrainingLevelSnapshot[] {
    if (!Array.isArray(value)) return [];
    return value
      .map((item) => this.toTrainingLevelSnapshot(item))
      .filter((item): item is TrainingLevelSnapshot => item != null)
      .sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id);
  }

  private snapshotsNeedRepair(
    current: unknown,
    next: TrainingLevelSnapshot[],
  ): boolean {
    const parsed = this.parseTrainingLevelSnapshots(current);
    if (parsed.length !== next.length) return true;
    return parsed.some(
      (item, index) =>
        item.id !== next[index].id ||
        item.displayOrder !== next[index].displayOrder,
    );
  }

  private async resolveReceivableLevelSnapshots(
    receivable: CITrainingReceivable,
  ): Promise<TrainingLevelSnapshot[]> {
    const snapshots = this.parseTrainingLevelSnapshots(receivable.trainingLevelIds);
    const expectedCount = receivable.levelTo - receivable.levelFrom + 1;
    if (
      snapshots.length === expectedCount &&
      snapshots.every(
        (level) =>
          level.displayOrder >= receivable.levelFrom &&
          level.displayOrder <= receivable.levelTo,
      )
    ) {
      return snapshots;
    }

    const programLevels = await this.catalog.findTrainingLevelsByProgram(
      receivable.programId,
    );
    return programLevels
      .map((level: any) => ({
        id: Number(level.id),
        name: String(level.name),
        code: String(level.code),
        displayOrder: Number(level.displayOrder),
      }))
      .filter(
        (level) =>
          Number.isInteger(level.id) &&
          Number.isInteger(level.displayOrder) &&
          level.displayOrder >= receivable.levelFrom &&
          level.displayOrder <= receivable.levelTo,
      )
      .sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id);
  }

  private async validateReceivablePlan(ci: CIModel, inputs: ReceivableInput[]) {
    if (!inputs.length) {
      throw new ErrorException('BAD_REQUEST', 'At least one receivable is required');
    }

    const programLevels = await this.catalog.findTrainingLevelsByProgram(ci.programId);
    if (!programLevels.length) {
      throw new ErrorException('BAD_REQUEST', 'This program has no CI training levels');
    }

    const sorted = [...programLevels].sort((a: any, b: any) =>
      a.displayOrder === b.displayOrder ? a.id - b.id : a.displayOrder - b.displayOrder,
    );
    const minOrder: number = sorted[0].displayOrder;
    const maxOrder: number = sorted[sorted.length - 1].displayOrder;
    const levelsByDisplayOrder = new Map<number, any>(
      sorted.map((l: any) => [l.displayOrder, l]),
    );

    const sortedInputs = [...inputs].sort((a, b) => Number(a.levelFrom) - Number(b.levelFrom));
    let expectedNext = minOrder;
    const normalized: Array<{
      receivableOrder: number;
      label: string;
      levelFrom: number;
      levelTo: number;
      trainingLevelIds: { id: number; name: string; code: string; displayOrder: number }[];
      fee: number;
    }> = [];

    for (let i = 0; i < sortedInputs.length; i++) {
      const inst = sortedInputs[i];
      const levelFrom = Number(inst.levelFrom);
      const levelTo = Number(inst.levelTo);
      const fee = Number(inst.fee);

      if (!Number.isFinite(fee) || fee < 0) {
        throw new ErrorException('BAD_REQUEST', 'Each receivable fee must be >= 0');
      }
      if (!Number.isInteger(levelFrom) || levelFrom < minOrder) {
        throw new ErrorException('BAD_REQUEST', `levelFrom must be >= ${minOrder}`);
      }
      if (!Number.isInteger(levelTo) || levelTo > maxOrder) {
        throw new ErrorException('BAD_REQUEST', `levelTo must be <= ${maxOrder}`);
      }
      if (levelFrom > levelTo) {
        throw new ErrorException('BAD_REQUEST', 'levelFrom must be <= levelTo');
      }
      if (levelFrom !== expectedNext) {
        throw new ErrorException(
          'BAD_REQUEST',
          `Receivable ranges must be contiguous. Expected range to start at ${expectedNext}`,
        );
      }

      const rangeLevels: { id: number; name: string; code: string; displayOrder: number }[] = [];
      for (let d = levelFrom; d <= levelTo; d++) {
        const level = levelsByDisplayOrder.get(d);
        if (!level) {
          throw new ErrorException('BAD_REQUEST', `No training level at display order ${d}`);
        }
        rangeLevels.push({ id: level.id, name: level.name, code: level.code, displayOrder: level.displayOrder });
      }

      normalized.push({
        receivableOrder: i + 1,
        label: (inst.label?.trim()) || `Receivable ${i + 1}`,
        levelFrom,
        levelTo,
        trainingLevelIds: rangeLevels,
        fee,
      });
      expectedNext = levelTo + 1;
    }

    if (expectedNext !== maxOrder + 1) {
      throw new ErrorException(
        'BAD_REQUEST',
        `Receivable plan must cover all program levels up to display order ${maxOrder}`,
      );
    }

    return normalized;
  }

  async createReceivablePlan(input: {
    instructorId: number;
    admin: AdminJwtPayload;
    receivables: ReceivableInput[];
  }) {
    const ci = await this.ensureInstructor(input.instructorId);
    await this.assertStaffAdminRegion(input.admin, await this.getInstructorRegion(ci));

    const normalized = await this.validateReceivablePlan(ci, input.receivables);

    const existing = await this.receivables.findByInstructor(ci.id);
    if (existing.some((r) => r.status !== 'pending')) {
      throw new ErrorException(
        'INVALID_STATE',
        'Cannot replace plan: some receivables are already paid or waived',
      );
    }

    if (existing.length) {
      await this.receivables.destroy({ instructorId: ci.id } as any);
    }

    for (const inst of normalized) {
      const isAutoWaived = inst.fee === 0;
      const row = await this.receivables.create({
        instructorId: ci.id,
        programId: ci.programId,
        receivableOrder: inst.receivableOrder,
        label: inst.label,
        levelFrom: inst.levelFrom,
        levelTo: inst.levelTo,
        trainingLevelIds: inst.trainingLevelIds,
        fee: inst.fee,
        status: isAutoWaived ? 'waived' : 'pending',
        waivedBy: isAutoWaived ? input.admin.sub : null,
        waivedAt: isAutoWaived ? new Date() : null,
        createdBy: input.admin.sub,
        updatedBy: input.admin.sub,
      } as any);

      if (isAutoWaived) {
        await this.unlockReceivableLevels(row.id);
      }
    }

    return this.receivables.findByInstructor(ci.id);
  }

  async getReceivablesForInstructor(instructorId: number, admin: AdminJwtPayload) {
    const ci = await this.ensureInstructor(instructorId);
    await this.assertStaffAdminRegion(admin, await this.getInstructorRegion(ci));
    return this.receivables.findByInstructor(instructorId);
  }

  async getReceivablesForCI(instructorId: number) {
    await this.ensureInstructor(instructorId);
    return this.receivables.findByInstructor(instructorId);
  }

  async waiveReceivable(receivableId: number, admin: AdminJwtPayload, reason: string) {
    const row = await this.receivables.findById(receivableId);
    if (!row) throw new ErrorException('NOT_FOUND', 'Receivable not found');
    if (row.status !== 'pending') {
      throw new ErrorException('INVALID_STATE', 'Only pending receivables can be waived');
    }

    const ci = await this.ensureInstructor(row.instructorId);
    await this.assertStaffAdminRegion(admin, await this.getInstructorRegion(ci));

    await this.receivables.update(
      { id: receivableId } as any,
      { status: 'waived', waivedBy: admin.sub, waivedAt: new Date(), waiveReason: reason, updatedBy: admin.sub } as any,
    );

    await this.unlockReceivableLevels(receivableId);
  }

  async editReceivable(input: {
    receivableId: number;
    admin: AdminJwtPayload;
    patch: { levelFrom?: number; levelTo?: number; fee?: number; label?: string };
  }) {
    const row = await this.receivables.findById(input.receivableId);
    if (!row) throw new ErrorException('NOT_FOUND', 'Receivable not found');
    if (row.status !== 'pending') {
      throw new ErrorException('INVALID_STATE', 'Only pending receivables can be edited');
    }

    const ci = await this.ensureInstructor(row.instructorId);
    await this.assertStaffAdminRegion(input.admin, await this.getInstructorRegion(ci));

    const newLevelFrom = input.patch.levelFrom ?? row.levelFrom;
    const newLevelTo = input.patch.levelTo ?? row.levelTo;
    const newFee = input.patch.fee ?? Number(row.fee);
    const newLabel = input.patch.label ?? row.label;

    if (newLevelFrom > newLevelTo) {
      throw new ErrorException('BAD_REQUEST', 'levelFrom must be <= levelTo');
    }
    if (!Number.isFinite(newFee) || newFee < 0) {
      throw new ErrorException('BAD_REQUEST', 'fee must be >= 0');
    }

    const siblings = await this.receivables.findByInstructor(row.instructorId);
    for (const sibling of siblings) {
      if (sibling.id === row.id) continue;
      const overlapStart = Math.max(newLevelFrom, sibling.levelFrom);
      const overlapEnd = Math.min(newLevelTo, sibling.levelTo);
      if (overlapStart <= overlapEnd) {
        throw new ErrorException(
          'BAD_REQUEST',
          `Level range overlaps with ${sibling.label}`,
        );
      }
    }

    const programLevels = await this.catalog.findTrainingLevelsByProgram(ci.programId);
    const levelsByDisplayOrder = new Map<number, any>(
      programLevels.map((l: any) => [l.displayOrder, l]),
    );
    const newTrainingLevelIds: { id: number; name: string; code: string; displayOrder: number }[] = [];
    for (let d = newLevelFrom; d <= newLevelTo; d++) {
      const level = levelsByDisplayOrder.get(d);
      if (!level) {
        throw new ErrorException('BAD_REQUEST', `No training level at display order ${d}`);
      }
      newTrainingLevelIds.push({ id: level.id, name: level.name, code: level.code, displayOrder: level.displayOrder });
    }

    await this.receivables.update(
      { id: input.receivableId } as any,
      {
        levelFrom: newLevelFrom,
        levelTo: newLevelTo,
        trainingLevelIds: newTrainingLevelIds,
        fee: newFee,
        label: newLabel,
        updatedBy: input.admin.sub,
      } as any,
    );

    return this.receivables.findById(input.receivableId);
  }

  async deleteCIReceivable(receivableId: number, admin: AdminJwtPayload) {
    const row = await this.receivables.findById(receivableId);
    if (!row) throw new ErrorException('NOT_FOUND', 'Receivable not found');
    if (row.status !== 'pending') {
      throw new ErrorException('INVALID_STATE', 'Only pending receivables can be deleted');
    }

    const ci = await this.ensureInstructor(row.instructorId);
    await this.assertStaffAdminRegion(admin, await this.getInstructorRegion(ci));

    await this.receivables.destroy({ id: receivableId } as any);
  }

  async repairReceivableUnlock(receivableId: number, admin: AdminJwtPayload) {
    const row = await this.receivables.findById(receivableId);
    if (!row) throw new ErrorException('NOT_FOUND', 'Receivable not found');
    if (row.status !== 'paid' && row.status !== 'waived') {
      throw new ErrorException(
        'INVALID_STATE',
        'Only paid or waived receivables can be repaired',
      );
    }

    const ci = await this.ensureInstructor(row.instructorId);
    await this.assertStaffAdminRegion(admin, await this.getInstructorRegion(ci));
    await this.unlockReceivableLevels(row.id);
    const trainings = await this.getTrainingsOrdered(row.instructorId);
    const levelIds = new Set(
      (await this.resolveReceivableLevelSnapshots(row)).map((level) => level.id),
    );
    return {
      receivable: await this.receivables.findById(row.id),
      unlockedTrainingCount: trainings.filter((training) =>
        levelIds.has(training.trainingLevelId),
      ).length,
    };
  }

  async adminForceSetCompletion(input: {
    instructorId: number;
    admin: AdminJwtPayload;
    completedThrough: number;
  }): Promise<void> {
    const ci = await this.ensureInstructor(input.instructorId);
    await this.assertStaffAdminRegion(input.admin, await this.getInstructorRegion(ci));

    const programLevels = await this.catalog.findTrainingLevelsByProgram(ci.programId);
    if (!programLevels.length) {
      throw new ErrorException('BAD_REQUEST', 'Program has no training levels');
    }
    const maxDisplayOrder = Math.max(...programLevels.map((l: any) => l.displayOrder));
    if (input.completedThrough < 1 || input.completedThrough > maxDisplayOrder) {
      throw new ErrorException(
        'BAD_REQUEST',
        `completedThrough must be between 1 and ${maxDisplayOrder}`,
      );
    }

    const allReceivables = await this.receivables.findByInstructor(input.instructorId);
    for (const receivable of allReceivables) {
      if (receivable.status === 'pending' && receivable.levelFrom <= input.completedThrough) {
        await this.receivables.update(
          { id: receivable.id } as any,
          {
            status: 'waived',
            waivedBy: input.admin.sub,
            waivedAt: new Date(),
            waiveReason: 'Bulk waive via completion state',
            updatedBy: input.admin.sub,
          } as any,
        );
        await this.unlockReceivableLevels(receivable.id);
      }
    }

    const trainings = await this.getTrainingsOrdered(input.instructorId);
    const toComplete = trainings.filter(
      (t) => t.paid && !t.isCompleted && t.displayOrder <= input.completedThrough,
    );
    if (toComplete.length) {
      await this.trainings.bulkUpdateCompletionState(
        toComplete.map((t) => ({ id: t.id, isCompleted: true, marks: 80 })),
      );
    }

    await this.evaluateProgressAndAssign(input.instructorId);
  }

  private async getTrainingsOrdered(instructorId: number): Promise<CITraining[]> {
    return this.trainings.findAll({
      where: { instructorId } as any,
      order: [['displayOrder', 'ASC']],
    } as any);
  }

  private async markTrainingAssignment(
    training: CITraining,
    status: 'WAITING' | 'ASSIGNED',
    region: string,
    sessionId: number | null,
    sessionDate: string | null,
    updatedBy: number | null,
  ) {
    await this.assignments.clearOpenAssignmentsForTraining(training.id);
    await this.assignments.create({
      trainingId: training.id,
      sessionId,
      instructorId: training.instructorId,
      trainingLevelId: training.trainingLevelId,
      region,
      status,
      theoryMarks: null,
      practicalMarks: null,
      passed: null,
      assignedAt: status === 'ASSIGNED' ? new Date() : null,
      attemptedAt: null,
      completedAt: null,
      notes: null,
      createdBy: updatedBy,
      updatedBy,
    } as any);

    await this.trainings.update(
      { id: training.id } as any,
      {
        dateOfTraining: sessionDate,
        additionalDetails: status,
      } as any,
    );
  }

  private async assignTrainingToSessionOrWaiting(
    training: CITraining,
    updatedBy: number | null = null,
  ) {
    const ci = await this.ensureInstructor(training.instructorId);
    await this.ensureInstructorValid(ci);
    const region = await this.getInstructorRegion(ci);
    const today = this.day();

    const session = await this.sessions.findFutureSession(
      training.trainingLevelId,
      region,
      today,
    );
    if (session) {
      await this.markTrainingAssignment(
        training,
        'ASSIGNED',
        region,
        session.id,
        session.sessionDate,
        updatedBy,
      );
      return;
    }

    await this.markTrainingAssignment(
      training,
      'WAITING',
      region,
      null,
      null,
      updatedBy,
    );
  }

  /**
   * Resolves the CI's current next-eligible training by walking the program's
   * `nextLevelId` chain (mirrors student progression, which advances via
   * `Level.nextLevelId`). The catalog chain is the source of order; advancement
   * stays payment-gated. The first non-completed level in chain order is the
   * current one: returned iff the CI has a paid `ci_training` row for it.
   * Returns null when every level is completed (terminal — finished all
   * training) or the next level isn't unlocked yet (waiting for payment).
   */
  private async findNextEligibleTraining(
    instructorId: number,
  ): Promise<CITraining | null> {
    const ci = await this.ensureInstructor(instructorId);
    const [levels, rows] = await Promise.all([
      this.catalog.findTrainingLevelsByProgram(ci.programId),
      this.getTrainingsOrdered(instructorId),
    ]);

    const levelById = new Map<
      number,
      { id: number; nextLevelId: number | null }
    >();
    for (const lvl of levels) {
      levelById.set(lvl.id, { id: lvl.id, nextLevelId: lvl.nextLevelId });
    }
    const rowByLevelId = new Map<number, CITraining>();
    for (const row of rows) rowByLevelId.set(row.trainingLevelId, row);

    let cursor = levels.length ? levelById.get(levels[0].id) : undefined;
    const visited = new Set<number>();
    while (cursor && !visited.has(cursor.id)) {
      visited.add(cursor.id);
      const row = rowByLevelId.get(cursor.id);
      if (row?.isCompleted) {
        cursor =
          cursor.nextLevelId != null
            ? levelById.get(cursor.nextLevelId)
            : undefined;
        continue;
      }
      // First non-completed level in the chain is the current one: it's the
      // active training iff the CI has paid for it; otherwise nothing is active.
      return row?.paid ? row : null;
    }
    return null;
  }

  private async evaluateProgressAndAssign(instructorId: number) {
    const next = await this.findNextEligibleTraining(instructorId);
    await this.trainings.setActiveTrainingForInstructor(
      instructorId,
      next ? next.id : null,
    );
    if (!next) return;
    // Idempotency guard: skip if an open assignment already exists for this training
    const openAssignment = await this.assignments.findOpenByTraining(next.id);
    if (openAssignment) return;
    await this.assignTrainingToSessionOrWaiting(next);
  }

  private async assignWaitingForSession(sessionId: number) {
    const session = await this.sessions.findById(sessionId);
    if (!session) throw new ErrorException('NOT_FOUND', 'Training session not found');
    const today = this.day();
    if (session.sessionDate < today || !session.isActive) return;

    const waiting = await this.assignments.findWaitingByRegionAndLevel(
      session.region,
      session.trainingLevelId,
    );

    for (const assignment of waiting) {
      const training = await this.trainings.findById(assignment.trainingId);
      if (!training || training.isCompleted || !training.paid) {
        await this.assignments.update(
          { id: assignment.id } as any,
          { status: 'CANCELLED' } as any,
        );
        continue;
      }

      const ci = await this.instructors.findById(assignment.instructorId);
      if (!ci) continue;
      const valid = await this.contracting.isCourseInstructorCurrentlyValid(ci.id);
      if (!valid) continue;

      const next = await this.findNextEligibleTraining(assignment.instructorId);
      if (!next || next.id !== training.id) continue;

      await this.assignments.update(
        { id: assignment.id } as any,
        {
          sessionId: session.id,
          status: 'ASSIGNED',
          assignedAt: new Date(),
          updatedBy: null,
        } as any,
      );
      await this.trainings.update(
        { id: training.id } as any,
        { dateOfTraining: session.sessionDate, additionalDetails: 'ASSIGNED' } as any,
      );
    }
  }

  onCourseInstructorApproved(_event: CourseInstructorApprovedEvent) {
    // No-op: ci_training rows are created on receivable payment/waive, not at approval time.
  }

  private getPendingReceivablePayment(input: {
    paymentId?: number | null;
    courseInstructorId: number;
    franchiseeId: number;
    franchiseId: string;
    amount: number;
    ciTrainingReceivableId: number;
  }) {
    if (input.paymentId == null) return null;
    return this.billing.getPendingCourseInstructorTrainingPayment({
      paymentId: input.paymentId,
      courseInstructorId: input.courseInstructorId,
      franchiseeId: input.franchiseeId,
      franchiseId: input.franchiseId,
      amount: input.amount,
      ciTrainingReceivableId: input.ciTrainingReceivableId,
    });
  }

  private abandonSupersededReceivablePayment(
    courseInstructorId: number,
    paymentId: number,
    note: string,
  ) {
    return this.billing
      .abandonCourseInstructorTrainingPayment({
        courseInstructorId,
        paymentId,
        note,
      })
      .catch(() => undefined);
  }

  async initiateReceivablePayment(receivableId: number, instructorId: number) {
    const receivable = await this.receivables.findById(receivableId);
    if (!receivable) throw new ErrorException('NOT_FOUND', 'Receivable not found');
    if (receivable.instructorId !== instructorId) throw new ErrorException('FORBIDDEN');
    if (receivable.status !== 'pending') {
      throw new ErrorException('INVALID_STATE', 'This receivable is already paid or waived');
    }

    const ci = await this.ensureInstructor(instructorId);
    await this.ensureInstructorValid(ci);

    const priorReceivables = await this.receivables.findByInstructor(instructorId);
    const blockers = priorReceivables.filter(
      (r) => r.receivableOrder < receivable.receivableOrder && r.status === 'pending',
    );
    if (blockers.length) {
      throw new ErrorException(
        'BAD_REQUEST',
        `Receivable ${blockers[0].receivableOrder} must be paid or waived before this one`,
      );
    }

    const fee = Number(receivable.fee);
    if (fee <= 0) {
      throw new ErrorException('BAD_REQUEST', 'Receivable amount must be greater than zero');
    }

    const franchise = await this.franchiseReads.findById(ci.franchiseId);
    if (!franchise?.franchiseeId) {
      throw new ErrorException('INVALID_STATE', 'Instructor franchise owner not found for payment');
    }

    const existingPayment = await this.getPendingReceivablePayment({
      paymentId: receivable.paymentId,
      courseInstructorId: ci.id,
      franchiseeId: franchise.franchiseeId,
      franchiseId: ci.franchiseId,
      amount: fee,
      ciTrainingReceivableId: receivable.id,
    });
    if (existingPayment) return existingPayment;

    const startingPaymentId = receivable.paymentId ?? null;
    const payment = await this.billing.initiateCourseInstructorTrainingPayment({
      courseInstructorId: ci.id,
      franchiseeId: franchise.franchiseeId,
      franchiseId: ci.franchiseId,
      amount: fee,
      ciTrainingReceivableId: receivable.id,
    });

    let attachResult: { kind: 'attached' } | { kind: 'superseded'; paymentId: number };
    try {
      attachResult = await this.transactions.run(async (t) => {
        const current = await this.receivables.findByIdForUpdate(receivableId, t);
        if (!current) throw new ErrorException('NOT_FOUND', 'Receivable not found');
        if (current.instructorId !== instructorId) throw new ErrorException('FORBIDDEN');
        if (current.status !== 'pending') {
          throw new ErrorException('INVALID_STATE', 'This receivable is already paid or waived');
        }
        if (
          current.paymentId != null &&
          current.paymentId !== startingPaymentId &&
          current.paymentId !== payment.paymentId
        ) {
          return { kind: 'superseded' as const, paymentId: current.paymentId };
        }
        await this.receivables.update(
          { id: current.id } as any,
          { paymentId: payment.paymentId, updatedBy: instructorId } as any,
          { transaction: t },
        );
        return { kind: 'attached' as const };
      });
    } catch (error) {
      await this.abandonSupersededReceivablePayment(
        ci.id,
        payment.paymentId,
        'receivable_attach_failed',
      );
      throw error;
    }

    if (attachResult.kind === 'superseded') {
      const reusablePayment = await this.getPendingReceivablePayment({
        paymentId: attachResult.paymentId,
        courseInstructorId: ci.id,
        franchiseeId: franchise.franchiseeId,
        franchiseId: ci.franchiseId,
        amount: fee,
        ciTrainingReceivableId: receivable.id,
      });
      await this.abandonSupersededReceivablePayment(
        ci.id,
        payment.paymentId,
        `superseded_by_payment_${attachResult.paymentId}`,
      );
      if (reusablePayment) return reusablePayment;
      throw new ErrorException('INVALID_STATE', 'Another payment attempt is in progress; please retry');
    }

    return payment;
  }

  // Transitional payload extra (ciTrainingReceivableId) rides the event until
  // the receivables absorption replaces this listener with ITEM_SETTLED.
  async onPaymentCaptured(
    event: PaymentCapturedEvent & { ciTrainingReceivableId?: number | null },
  ) {
    if (event.paymentType !== PaymentType.CI_TRAINING_FEE) return;
    if (event.ciTrainingReceivableId == null) return;

    let instructorId: number | null = null;

    await this.transactions.run(async (t) => {
      const receivable = await this.receivables.findByIdForUpdate(event.ciTrainingReceivableId!, t);
      if (!receivable) return;
      if (receivable.status === 'pending') {
        await this.receivables.update(
          { id: receivable.id } as any,
          {
            status: 'paid',
            paymentId: event.paymentId,
            paidAt: event.paidAt ?? new Date(),
            updatedBy: receivable.instructorId,
          } as any,
          { transaction: t },
        );

        // CI operational standing (valid/expired/void) is derived from the CI
        // agreement, so a paid training receivable no longer flips a CI status
        // column. Credentials/login remain gated by `course_instructor.isActive`.
      } else if (receivable.status !== 'paid' && receivable.status !== 'waived') {
        return;
      }

      instructorId = receivable.instructorId;
    });

    if (instructorId != null) {
      await this.unlockReceivableLevels(event.ciTrainingReceivableId);
    }
  }

  async onPaymentAbandoned(event: PaymentAbandonedEvent) {
    if (event.paymentType !== PaymentType.CI_TRAINING_FEE) return;
    await this.receivables.update(
      { paymentId: event.paymentId, status: 'pending' } as any,
      { paymentId: null } as any,
    );
  }

  private async unlockReceivableLevels(receivableId: number) {
    const receivable = await this.receivables.findById(receivableId);
    if (!receivable) return;
    if (receivable.status !== 'paid' && receivable.status !== 'waived') return;
    const { instructorId } = receivable;
    const trainingLevelIds = await this.resolveReceivableLevelSnapshots(receivable);
    if (!trainingLevelIds.length) {
      throw new ErrorException(
        'INVALID_STATE',
        'Receivable has no training levels to unlock',
      );
    }

    if (this.snapshotsNeedRepair(receivable.trainingLevelIds, trainingLevelIds)) {
      await this.receivables.update(
        { id: receivable.id } as any,
        { trainingLevelIds } as any,
      );
    }

    for (const levelSnap of trainingLevelIds) {
      const existing = await this.trainings.findOne({
        instructorId,
        trainingLevelId: levelSnap.id,
      } as any);

      if (existing) {
        if (!existing.paid) {
          await this.trainings.update(
            { id: existing.id } as any,
            { paid: true } as any,
          );
        }
      } else {
        await this.trainings.create({
          instructorId,
          trainingLevelId: levelSnap.id,
          displayOrder: levelSnap.displayOrder,
          amount: 0,
          paid: true,
          isActive: false,
          isCompleted: false,
          additionalDetails: null,
        } as any);
      }
    }

    await this.evaluateProgressAndAssign(instructorId);
  }

  async createSession(input: {
    trainingLevelId: number;
    sessionDate: string;
    region?: string;
    notes?: string | null;
    admin: AdminJwtPayload;
  }) {
    const level = await this.catalog.findTrainingLevelById(input.trainingLevelId);
    if (!level) throw new ErrorException('NOT_FOUND', 'Training level not found');
    const region = this.canonicalizeRegion(
      input.region ?? input.admin.state ?? '',
      input.admin,
    );
    if (!region) {
      throw new ErrorException(
        'BAD_REQUEST',
        'Region is required to create a training session',
      );
    }
    this.assertStaffAdminRegion(input.admin, region);

    const row = await this.sessions.create({
      trainingLevelId: input.trainingLevelId,
      region,
      sessionDate: input.sessionDate,
      notes: input.notes ?? null,
      isActive: true,
      createdBy: input.admin.sub,
      updatedBy: input.admin.sub,
    } as any);

    return row;
  }

  async updateSession(
    sessionId: number,
    patch: Partial<{
      sessionDate: string;
      region: string;
      notes: string | null;
      isActive: boolean;
    }>,
    admin: AdminJwtPayload,
  ) {
    const row = await this.sessions.findById(sessionId);
    if (!row) throw new ErrorException('NOT_FOUND', 'Training session not found');
    const nextRegion = patch.region
      ? this.canonicalizeRegion(patch.region, admin)
      : row.region.trim();
    this.assertStaffAdminRegion(admin, row.region);
    this.assertStaffAdminRegion(admin, nextRegion);

    await this.sessions.update(
      { id: sessionId } as any,
      {
        sessionDate: patch.sessionDate ?? row.sessionDate,
        region: nextRegion,
        notes: patch.notes !== undefined ? patch.notes : row.notes,
        isActive: patch.isActive ?? row.isActive,
        updatedBy: admin.sub,
      } as any,
    );

    return this.sessions.findById(sessionId);
  }

  async completeSession(sessionId: number, admin: AdminJwtPayload) {
    const session = await this.sessions.findById(sessionId);
    if (!session) throw new ErrorException('NOT_FOUND', 'Training session not found');
    this.assertStaffAdminRegion(admin, session.region);
    if ((session as any).status === 'COMPLETED') {
      throw new ErrorException('INVALID_STATE', 'Session is already completed');
    }
    await this.sessions.update(
      { id: sessionId } as any,
      { status: 'COMPLETED', updatedBy: admin.sub } as any,
    );
    return this.sessions.findById(sessionId);
  }

  async listSessionsForFranchisee(
    franchisee: FranchiseeJwtPayload,
    filter: {
      trainingLevelId?: number;
      programId?: number;
      fromDate?: string;
      toDate?: string;
    },
  ) {
    const franchise = await this.franchiseReads.findById(franchisee.franchiseId);
    if (!franchise?.state) {
      throw new ErrorException('INVALID_STATE', 'Franchise region not found');
    }
    const region = franchise.state.trim();

    if (filter.programId && !filter.trainingLevelId) {
      const levels = await this.catalog.findTrainingLevelsByProgram(filter.programId);
      const levelIds = levels.map((l: { id: number }) => l.id);
      return this.sessions.listForFranchisee(region, {
        trainingLevelIds: levelIds,
        fromDate: filter.fromDate,
        toDate: filter.toDate,
      });
    }

    return this.sessions.listForFranchisee(region, {
      trainingLevelId: filter.trainingLevelId,
      fromDate: filter.fromDate,
      toDate: filter.toDate,
    });
  }

  /**
   * Training levels are program-scoped (`ci_training_level.programId`), so a
   * session's level pins the program a franchisee is assigning within. Returns
   * null only when the level can't be resolved.
   */
  private async getSessionProgramId(
    trainingLevelId: number,
  ): Promise<number | null> {
    const level = await this.catalog.findTrainingLevelById(trainingLevelId);
    return level?.programId ?? null;
  }

  async listWaitingForSession(
    sessionId: number,
    franchisee: FranchiseeJwtPayload,
    scopedProgramId?: number,
  ) {
    const franchise = await this.franchiseReads.findById(franchisee.franchiseId);
    if (!franchise?.state) {
      throw new ErrorException('INVALID_STATE', 'Franchise region not found');
    }
    const region = franchise.state.trim();

    const session = await this.sessions.findById(sessionId);
    if (!session) throw new ErrorException('NOT_FOUND', 'Training session not found');

    if (this.normalizeRegion(session.region) !== this.normalizeRegion(region)) {
      throw new ErrorException('FORBIDDEN', 'Session does not belong to your region');
    }

    // A franchisee may only see CIs of their currently switched franchise +
    // program. The program is the header scope passed from the client; it falls
    // back to the session's own program when no scope was sent.
    const programId =
      scopedProgramId ?? (await this.getSessionProgramId(session.trainingLevelId));

    const waiting = await this.assignments.findWaitingByRegionAndLevel(
      region,
      session.trainingLevelId,
    );

    const eligible: Array<{
      assignmentId: number;
      instructorId: number;
      instructorName: string | null;
      instructorCode: string | null;
      franchiseName: string | null;
      region: string;
      trainingLevelId: number;
    }> = [];

    for (const assignment of waiting) {
      const row =
        typeof (assignment as any).get === 'function'
          ? (assignment as any).get({ plain: true })
          : assignment;

      const instructor = await this.instructors.findById(row.instructorId);
      // Scope to this franchise + program profile — the region query returns
      // every franchise's CIs in the state, across programs.
      if (
        !instructor ||
        instructor.franchiseId !== franchisee.franchiseId ||
        (programId != null && instructor.programId !== programId)
      ) {
        continue;
      }

      // Only surface CIs whose current (next-eligible) paid, not-yet-completed
      // training is this very assignment. This drops CIs who have already
      // cleared this level and mirrors what bulk-assign will actually accept.
      const valid = await this.contracting.isCourseInstructorCurrentlyValid(
        instructor.id,
      );
      if (!valid) continue;
      const next = await this.findNextEligibleTraining(row.instructorId);
      if (!next || next.id !== row.trainingId) continue;

      const franchise2 = await this.franchiseReads.findById(
        instructor.franchiseId,
      );
      eligible.push({
        assignmentId: row.id,
        instructorId: row.instructorId,
        instructorName: instructor.name ?? null,
        instructorCode: instructor.instructorCode ?? null,
        franchiseName: franchise2?.name ?? null,
        region: row.region,
        trainingLevelId: row.trainingLevelId,
      });
    }

    return eligible;
  }

  async listSessionAssignmentsForFranchisee(
    sessionId: number,
    franchisee: FranchiseeJwtPayload,
    scopedProgramId?: number,
  ) {
    const franchise = await this.franchiseReads.findById(franchisee.franchiseId);
    if (!franchise?.state) {
      throw new ErrorException('INVALID_STATE', 'Franchise region not found');
    }
    const region = franchise.state.trim();

    const session = await this.sessions.findById(sessionId);
    if (!session) throw new ErrorException('NOT_FOUND', 'Training session not found');

    if (this.normalizeRegion(session.region) !== this.normalizeRegion(region)) {
      throw new ErrorException('FORBIDDEN', 'Session does not belong to your region');
    }

    // Show only this franchise + program's CIs — the session is region-wide and
    // can hold other franchises' assignments. Program is the header scope passed
    // from the client, falling back to the session's own program.
    const programId =
      scopedProgramId ?? (await this.getSessionProgramId(session.trainingLevelId));

    const assignments = await this.assignments.listBySession(sessionId);

    const result: Array<{
      assignmentId: number;
      instructorId: number;
      instructorName: string | null;
      instructorCode: string | null;
      franchiseName: string | null;
      region: string;
      trainingLevelId: number;
      status: 'ASSIGNED' | 'COMPLETED';
    }> = [];

    for (const assignment of assignments) {
      const row =
        typeof (assignment as any).get === 'function'
          ? (assignment as any).get({ plain: true })
          : assignment;
      if (row.status !== 'ASSIGNED' && row.status !== 'COMPLETED') continue;

      const instructor = await this.instructors.findById(row.instructorId);
      if (
        !instructor ||
        instructor.franchiseId !== franchisee.franchiseId ||
        (programId != null && instructor.programId !== programId)
      ) {
        continue;
      }

      const franchise2 = await this.franchiseReads.findById(
        instructor.franchiseId,
      );
      result.push({
        assignmentId: row.id,
        instructorId: row.instructorId,
        instructorName: instructor.name ?? null,
        instructorCode: instructor.instructorCode ?? null,
        franchiseName: franchise2?.name ?? null,
        region: row.region,
        trainingLevelId: row.trainingLevelId,
        status: row.status as 'ASSIGNED' | 'COMPLETED',
      });
    }

    return result;
  }

  async franchiseeBulkAssignToSession(
    sessionId: number,
    franchisee: FranchiseeJwtPayload,
    assignmentIds: number[],
  ) {
    const franchise = await this.franchiseReads.findById(franchisee.franchiseId);
    if (!franchise?.state) {
      throw new ErrorException('INVALID_STATE', 'Franchise region not found');
    }
    const region = franchise.state.trim();

    const session = await this.sessions.findById(sessionId);
    if (!session) throw new ErrorException('NOT_FOUND', 'Training session not found');

    if (this.normalizeRegion(session.region) !== this.normalizeRegion(region)) {
      throw new ErrorException('FORBIDDEN', 'Session does not belong to your region');
    }
    if ((session as any).status === 'COMPLETED') {
      throw new ErrorException('INVALID_STATE', 'Cannot assign to a completed session');
    }
    const today = this.day();
    if (session.sessionDate < today || !session.isActive) {
      throw new ErrorException('INVALID_STATE', 'Session is not available for assignment');
    }

    // A franchisee may only assign CIs of their currently switched franchise +
    // the program this session belongs to.
    const programId = await this.getSessionProgramId(session.trainingLevelId);

    const idSet = new Set(assignmentIds);
    const waiting = await this.assignments.findWaitingByRegionAndLevel(
      region,
      session.trainingLevelId,
    );
    const selected = waiting.filter((a) => idSet.has(a.id));

    let assigned = 0;
    let skipped = 0;

    for (const assignment of selected) {
      const training = await this.trainings.findById(assignment.trainingId);
      if (!training || training.isCompleted || !training.paid) {
        await this.assignments.update(
          { id: assignment.id } as any,
          { status: 'CANCELLED' } as any,
        );
        skipped++;
        continue;
      }

      const ci = await this.instructors.findById(assignment.instructorId);
      // Reject CIs outside the franchisee's switched franchise + program.
      if (
        !ci ||
        ci.franchiseId !== franchisee.franchiseId ||
        (programId != null && ci.programId !== programId)
      ) { skipped++; continue; }
      const valid = await this.contracting.isCourseInstructorCurrentlyValid(ci.id);
      if (!valid) { skipped++; continue; }

      const next = await this.findNextEligibleTraining(assignment.instructorId);
      if (!next || next.id !== training.id) { skipped++; continue; }

      await this.assignments.update(
        { id: assignment.id } as any,
        {
          sessionId: session.id,
          status: 'ASSIGNED',
          assignedAt: new Date(),
          updatedBy: null,
        } as any,
      );
      await this.trainings.update(
        { id: training.id } as any,
        { dateOfTraining: session.sessionDate, additionalDetails: 'ASSIGNED' } as any,
      );
      assigned++;
    }

    return { assigned, skipped };
  }

  async reassignAssignment(input: {
    assignmentId: number;
    targetSessionId: number;
    admin: AdminJwtPayload;
  }) {
    const assignment = await this.assignments.findById(input.assignmentId);
    if (!assignment) throw new ErrorException('NOT_FOUND', 'Assignment not found');
    CITrainingAssignmentEntity.reconstitute({ id: assignment.id, status: assignment.status }).assertAssignable();
    this.assertStaffAdminRegion(input.admin, assignment.region);

    const target = await this.sessions.findFutureSessionById(
      input.targetSessionId,
      assignment.trainingLevelId,
      assignment.region,
      this.day(),
    );
    if (!target) {
      throw new ErrorException(
        'BAD_REQUEST',
        'Target session must be future, active, and same level-region',
      );
    }

    await this.assignments.update(
      { id: assignment.id } as any,
      {
        sessionId: target.id,
        status: 'ASSIGNED',
        assignedAt: new Date(),
        updatedBy: input.admin.sub,
      } as any,
    );
    await this.trainings.update(
      { id: assignment.trainingId } as any,
      { dateOfTraining: target.sessionDate } as any,
    );
    return this.assignments.findById(assignment.id);
  }

  async completeAssignment(input: {
    assignmentId: number;
    admin: AdminJwtPayload;
    theoryMarks: number;
    practicalMarks?: number | null;
    notes?: string | null;
  }) {
    const assignment = await this.assignments.findById(input.assignmentId);
    if (!assignment) throw new ErrorException('NOT_FOUND', 'Assignment not found');
    CITrainingAssignmentEntity.reconstitute({ id: assignment.id, status: assignment.status }).assertCompletable();
    this.assertStaffAdminRegion(input.admin, assignment.region);

    const training = await this.trainings.findById(assignment.trainingId);
    if (!training) throw new ErrorException('NOT_FOUND', 'Training not found');
    if (training.isCompleted) {
      throw new ErrorException('INVALID_STATE', 'Training already completed');
    }

    const session = await this.sessions.findById(assignment.sessionId!);
    if (!session) throw new ErrorException('NOT_FOUND', 'Training session not found');
    if (session.sessionDate > this.day()) {
      throw new ErrorException(
        'INVALID_STATE',
        'Cannot record marks for a session that has not occurred yet',
      );
    }

    const ci = await this.ensureInstructor(training.instructorId);
    const valid = await this.contracting.isCourseInstructorCurrentlyValid(ci.id);
    if (!valid) {
      throw new ErrorException(
        'INVALID_STATE',
        'CI Agreement must be signed and valid to complete a training level',
      );
    }

    const level = await this.catalog.findTrainingLevelById(training.trainingLevelId);
    if (!level) throw new ErrorException('NOT_FOUND', 'Training level not found');
    const practicalRequired = !!level.practicalMarksRequired;
    if (practicalRequired && input.practicalMarks == null) {
      throw new ErrorException(
        'BAD_REQUEST',
        'Practical marks are required for this training level',
      );
    }

    const theoryTotal = Number(level.theoryTotalMarks ?? 0);
    const practicalTotal = Number(level.practicalTotalMarks ?? 0);
    if (Number(input.theoryMarks) < 0 || Number(input.theoryMarks) > theoryTotal) {
      throw new ErrorException(
        'BAD_REQUEST',
        `Theory marks must be between 0 and ${theoryTotal}`,
      );
    }
    if (
      practicalRequired &&
      input.practicalMarks != null &&
      (Number(input.practicalMarks) < 0 || Number(input.practicalMarks) > practicalTotal)
    ) {
      throw new ErrorException(
        'BAD_REQUEST',
        `Practical marks must be between 0 and ${practicalTotal}`,
      );
    }

    const passTheory = Number(input.theoryMarks) >= Number(level.theoryPassMark ?? 0);
    const passPractical = !practicalRequired
      ? true
      : Number(input.practicalMarks) >= Number(level.practicalPassMark ?? 0);
    const passed = passTheory && passPractical;

    const wrote = await this.transactions.run(async (t) => {
      const current = await this.assignments.findByIdForUpdate(input.assignmentId, t);
      if (!current || current.status !== 'ASSIGNED') return false;
      await this.assignments.update(
        { id: assignment.id } as any,
        {
          status: passed ? 'COMPLETED' : 'FAILED',
          theoryMarks: input.theoryMarks,
          practicalMarks: input.practicalMarks ?? null,
          passed,
          attemptedAt: new Date(),
          completedAt: passed ? new Date() : null,
          notes: input.notes ?? null,
          updatedBy: input.admin.sub,
        } as any,
        { transaction: t },
      );
      if (passed) {
        await this.trainings.update(
          { id: training.id } as any,
          {
            isCompleted: true,
            isActive: false,
            marks: input.theoryMarks,
            additionalDetails: 'COMPLETED',
          } as any,
          { transaction: t },
        );
      }
      return true;
    });
    if (!wrote) return this.assignments.findById(assignment.id);

    if (passed) {
      await this.evaluateProgressAndAssign(training.instructorId);
    } else {
      await this.assignTrainingToSessionOrWaiting(training, input.admin.sub);
    }

    return this.assignments.findById(assignment.id);
  }

  async getTrainingProgress(instructorId: number) {
    await this.ensureInstructor(instructorId);
    const [trainings, assignments, receivableRows] = await Promise.all([
      this.getTrainingsOrdered(instructorId),
      this.assignments.listByInstructor(instructorId),
      this.receivables.findByInstructor(instructorId),
    ]);

    const latestByTraining = new Map<number, any>();
    for (const assignment of assignments) {
      latestByTraining.set(assignment.trainingId, assignment);
    }

    const levelMap = new Map<number, any>();
    for (const row of trainings) {
      if (!levelMap.has(row.trainingLevelId)) {
        const level = await this.catalog.findTrainingLevelById(row.trainingLevelId);
        levelMap.set(row.trainingLevelId, level);
      }
    }

    return {
      trainings: trainings.map((row) => ({
        id: row.id,
        trainingLevelId: row.trainingLevelId,
        trainingLevel: levelMap.get(row.trainingLevelId),
        displayOrder: row.displayOrder,
        paid: row.paid,
        isCompleted: row.isCompleted,
        isActive: row.isActive,
        marks: row.marks,
        assignment: latestByTraining.get(row.id) ?? null,
      })),
      receivables: receivableRows.map((row) => ({
        id: row.id,
        receivableOrder: row.receivableOrder,
        label: row.label,
        levelFrom: row.levelFrom,
        levelTo: row.levelTo,
        fee: Number(row.fee),
        status: row.status,
        paidAt: row.paidAt,
        waivedAt: row.waivedAt,
      })),
    };
  }

  async getUpcomingTraining(instructorId: number) {
    await this.ensureInstructor(instructorId);
    const rows = await this.assignments.findUpcomingAssignmentsForInstructor(
      instructorId,
      this.day(),
    );
    const plain = rows.map((row) => row.get({ plain: true }) as any);
    plain.sort((a, b) => {
      const x = a.session?.sessionDate ?? '';
      const y = b.session?.sessionDate ?? '';
      return x.localeCompare(y);
    });
    return plain;
  }

  async getInstructorOnboardingTrainingState(instructorId: number) {
    const trainings = await this.getTrainingsOrdered(instructorId);
    const active = trainings.find((row) => row.isActive && !row.isCompleted) ?? null;
    const next = await this.findNextEligibleTraining(instructorId);
    const hasPaid = trainings.some((row) => row.paid);
    const hasCompleted = trainings.some((row) => row.isCompleted);
    const waiting = await this.assignments.findAll({
      where: { instructorId, status: 'WAITING' } as any,
    } as any);
    const upcoming = await this.getUpcomingTraining(instructorId);
    return {
      totalLevels: trainings.length,
      completedLevels: trainings.filter((row) => row.isCompleted).length,
      hasPaid,
      hasCompleted,
      activeTrainingId: active?.id ?? null,
      activeTrainingLevelId: active?.trainingLevelId ?? null,
      nextTrainingId: next?.id ?? null,
      nextTrainingLevelId: next?.trainingLevelId ?? null,
      waitingAssignments: waiting.length,
      upcomingAssignments: upcoming.length,
    };
  }

  async listSessions(filter: {
    region?: string;
    trainingLevelId?: number;
    fromDate?: string;
    toDate?: string;
    search?: string;
    admin: AdminJwtPayload;
  }) {
    const region = filter.region?.trim().toLowerCase();
    if (region) this.assertStaffAdminRegion(filter.admin, region);
    return this.sessions.listSessions({ ...filter, region });
  }

  async listAssignmentsBySession(sessionId: number, admin: AdminJwtPayload) {
    const session = await this.sessions.findById(sessionId);
    if (!session) throw new ErrorException('NOT_FOUND', 'Training session not found');
    this.assertStaffAdminRegion(admin, session.region);
    const assignments = await this.assignments.listBySession(sessionId);
    return Promise.all(
      assignments.map(async (assignment) => {
        const row =
          typeof (assignment as any).get === 'function'
            ? (assignment as any).get({ plain: true })
            : assignment;
        const instructor = await this.instructors.findById(row.instructorId);
        const franchise = instructor?.franchiseId
          ? await this.franchiseReads.findById(instructor.franchiseId)
          : null;
        return {
          ...row,
          instructorName: instructor?.name ?? null,
          instructorCode: instructor?.instructorCode ?? null,
          franchiseName: franchise?.name ?? null,
        };
      }),
    );
  }

  async listWaitingByRegionAndLevel(
    region: string | undefined,
    trainingLevelId: number | undefined,
    admin: AdminJwtPayload,
    search?: string,
  ) {
    let normalizedRegion = region?.trim()
      ? this.normalizeRegion(region)
      : undefined;

    if (normalizedRegion) {
      this.assertStaffAdminRegion(admin, normalizedRegion);
    } else if (admin.adminRole !== 'super') {
      const adminRegion = admin.state?.trim().toLowerCase();
      if (!adminRegion) {
        throw new ErrorException('FORBIDDEN');
      }
      normalizedRegion = adminRegion;
    }

    const raw = await this.assignments.listWaitingByRegionAndLevel({
      region: normalizedRegion,
      trainingLevelId,
    });

    // Enrich with instructor name, code, and franchise name (same pattern as listAssignmentsBySession).
    // N+1 trade-off: 1-2 queries per row, acceptable because the waiting list is typically small (<50 rows).
    const enriched = await Promise.all(
      raw.map(async (assignment) => {
        const row =
          typeof (assignment as any).get === 'function'
            ? (assignment as any).get({ plain: true })
            : assignment;
        const instructor = await this.instructors.findById(row.instructorId);
        const franchise = instructor?.franchiseId
          ? await this.franchiseReads.findById(instructor.franchiseId)
          : null;
        return {
          ...row,
          instructorName: instructor?.name ?? null,
          instructorCode: instructor?.instructorCode ?? null,
          franchiseName: franchise?.name ?? null,
        };
      }),
    );

    // In-memory search on enriched fields
    // Search columns: instructorName, instructorCode, franchiseName
    // (region is a dropdown filter, not in search scope)
    const term = search?.trim().toLowerCase();
    if (!term) return enriched;

    return enriched.filter((w) =>
      [w.instructorName, w.instructorCode, w.franchiseName]
        .some((field) => String(field ?? '').toLowerCase().includes(term)),
    );
  }

  async getInstructorProgressForAdmin(instructorId: number, admin: AdminJwtPayload) {
    const ci = await this.ensureInstructor(instructorId);
    await this.assertStaffAdminRegion(admin, await this.getInstructorRegion(ci as CIModel));
    return this.getTrainingProgress(instructorId);
  }

  async getActiveTrainingLevel(ciId: number) {
    const row = await this.trainings.findOne({
      instructorId: ciId,
      isActive: true,
      isCompleted: false,
    } as any);
    if (!row) return null;
    const level = await this.catalog.findTrainingLevelById(row.trainingLevelId);
    if (!level) return null;
    return { ...(level as any).toJSON?.() ?? level, materialsOrdered: row.materialsOrdered };
  }

  async onCIOrderCancelled(event: OrderManagementOrderCancelledEvent) {
    const orderType = event.orderType;
    if (
      orderType !== OrderType.CI_TRAINING &&
      orderType !== OrderType.STUDENT_LEVEL_REQUEST
    ) {
      return;
    }
    if (!event.instructorIds?.length) return;
    await this.trainings.clearMaterialsOrderedForInstructors(event.instructorIds);
  }

  async findNextCompletableTrainingId(instructorId: number) {
    const next = await this.findNextEligibleTraining(instructorId);
    return next?.id ?? null;
  }

  async completeTraining(trainingId: number, marks?: number) {
    const row = await this.trainings.findById(trainingId);
    if (!row) throw new ErrorException('NOT_FOUND');
    if (!row.paid) throw new ErrorException('INVALID_STATE', 'Training not paid');
    if (row.isCompleted) return row;

    await this.trainings.update(
      { id: trainingId } as any,
      {
        isCompleted: true,
        isActive: false,
        marks: marks ?? row.marks,
      } as any,
    );
    await this.evaluateProgressAndAssign(row.instructorId);
    return this.trainings.findById(trainingId);
  }

  async listEligibleForCertificate(
    franchiseId: string,
    levelIds: number[],
    programId?: number,
  ) {
    const uniqueLevelIds = [...new Set(levelIds.filter((id) => Number.isInteger(id) && id > 0))];
    if (!uniqueLevelIds.length) return [];

    const levelMap = await this.catalog.mapStudentLevelsToTrainingLevels(uniqueLevelIds);
    if (uniqueLevelIds.some((id) => !levelMap.has(id))) return [];
    const requiredTrainingLevelIds = [...new Set([...levelMap.values()])];

    const rows = await this.trainings.findAll({
      where: {
        trainingLevelId: { [Op.in]: requiredTrainingLevelIds },
        isCompleted: true,
      } as any,
      attributes: ['instructorId', 'trainingLevelId'],
    } as any);

    const completedByInstructor = new Map<number, Set<number>>();
    for (const row of rows as Array<{ instructorId: number; trainingLevelId: number }>) {
      const set = completedByInstructor.get(row.instructorId) ?? new Set<number>();
      set.add(row.trainingLevelId);
      completedByInstructor.set(row.instructorId, set);
    }

    if (!completedByInstructor.size) return [];
    const instructorIds = [...completedByInstructor.keys()];
    const candidates = await Promise.all(
      instructorIds.map((id) => this.instructors.findById(id)),
    );

    const validCandidates: any[] = [];
    for (const ci of candidates) {
      if (!ci) continue;
      if (ci.franchiseId !== franchiseId) continue;
      if (programId != null && ci.programId !== programId) continue;
      if (!(await this.contracting.isCourseInstructorCurrentlyValid(ci.id))) continue;
      const completed = completedByInstructor.get(ci.id) ?? new Set<number>();
      const eligible = requiredTrainingLevelIds.every((trainingLevelId) =>
        completed.has(trainingLevelId),
      );
      if (eligible) validCandidates.push(ci);
    }
    return validCandidates;
  }
}
