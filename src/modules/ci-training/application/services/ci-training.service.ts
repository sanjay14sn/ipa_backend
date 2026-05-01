import { Injectable } from '@nestjs/common';
import { Op } from '@sequelize/core';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { PaymentType } from '@shared/enums/domain.enums';
import {
  CourseInstructorApprovedEvent,
  PaymentVerifiedEvent,
} from '@shared/events/domain-events.classes';
import { ErrorException } from '@shared/errors/error-exception';
import { AcademicCatalogReadFacade } from '@academic-catalog/application/services/academic-catalog-read.facade';
import { PaymentService } from '@billing/application/services/payment.service';
import { ContractingReadFacade } from '@contracting/application/services/contracting-read.facade';
import { CourseInstructorReadFacade } from '@course-instructor/application/services/course-instructor-read.facade';
import { FranchiseNetworkReadFacade } from '@franchise-network/application/services/franchise-network-read.facade';
import { CILevelGraduationRepository } from '../../infrastructure/repositories/ci-level-graduation.repository';
import { CITrainingAssignmentRepository } from '../../infrastructure/repositories/ci-training-assignment.repository';
import { CITrainingFeeRepository } from '../../infrastructure/repositories/ci-training-fee.repository';
import { CITrainingPurchasePackageRepository } from '../../infrastructure/repositories/ci-training-purchase-package.repository';
import { CITrainingPurchaseRepository } from '../../infrastructure/repositories/ci-training-purchase.repository';
import { CITrainingRepository } from '../../infrastructure/repositories/ci-training.repository';
import { CITrainingSessionRepository } from '../../infrastructure/repositories/ci-training-session.repository';
import { CITraining } from '../../infrastructure/persistence/ci-training.model';

type CIModel = {
  id: number;
  franchiseId: string;
  programId: number;
  status: string;
};

type PurchaseStatus = 'PENDING' | 'PAID';

@Injectable()
export class CITrainingService {
  constructor(
    private readonly trainings: CITrainingRepository,
    private readonly fees: CITrainingFeeRepository,
    private readonly graduations: CILevelGraduationRepository,
    private readonly assignments: CITrainingAssignmentRepository,
    private readonly sessions: CITrainingSessionRepository,
    private readonly purchases: CITrainingPurchaseRepository,
    private readonly purchasePackages: CITrainingPurchasePackageRepository,
    private readonly instructors: CourseInstructorReadFacade,
    private readonly catalog: AcademicCatalogReadFacade,
    private readonly contracting: ContractingReadFacade,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
    private readonly billing: PaymentService,
  ) {}

  private day(date: Date = new Date()) {
    return date.toISOString().slice(0, 10);
  }

  private normalizeRegion(region: string) {
    return region.trim().toLowerCase();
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

  private hasCompletedPrerequisites(trainings: CITraining[], index: number): boolean {
    for (let i = 0; i < index; i += 1) {
      if (!trainings[i].isCompleted) return false;
    }
    return true;
  }

  private findNextEligibleTraining(trainings: CITraining[]): CITraining | null {
    for (let index = 0; index < trainings.length; index += 1) {
      const row = trainings[index];
      if (!row.paid || row.isCompleted) continue;
      if (!this.hasCompletedPrerequisites(trainings, index)) continue;
      return row;
    }
    return null;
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

  private async evaluateProgressAndAssign(instructorId: number) {
    const trainings = await this.getTrainingsOrdered(instructorId);
    const next = this.findNextEligibleTraining(trainings);
    await this.trainings.setActiveTrainingForInstructor(
      instructorId,
      next ? next.id : null,
    );
    if (!next) return;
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

      const all = await this.getTrainingsOrdered(assignment.instructorId);
      const next = this.findNextEligibleTraining(all);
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

  async bootstrapTrainingsForApprovedInstructor(instructorId: number) {
    const ci = await this.ensureInstructor(instructorId);
    const existing = await this.trainings.findAll({
      where: { instructorId } as any,
      order: [['displayOrder', 'ASC']],
    } as any);
    if (existing.length) return existing;

    const levels = await this.catalog.findTrainingLevelsByProgram(ci.programId);
    if (!levels.length) return [];
    await this.trainings.bulkCreateRows(
      levels.map((level, index) => ({
        instructorId,
        trainingLevelId: level.id,
        displayOrder: index + 1,
        amount: Number(level.fee ?? 0),
        paid: false,
        isActive: false,
        isCompleted: false,
        additionalDetails: null,
      })) as any,
    );
    return this.getTrainingsOrdered(instructorId);
  }

  onCourseInstructorApproved(event: CourseInstructorApprovedEvent) {
    return this.bootstrapTrainingsForApprovedInstructor(event.instructorId);
  }

  async listTrainingPackagesForInstructor(instructorId: number) {
    const ci = await this.ensureInstructor(instructorId);
    const packages = await this.catalog.listTrainingPackagesByProgram(ci.programId);
    const purchases = await this.purchases.findPendingOrPaidByInstructor(instructorId);
    const purchaseMap = new Map<number, PurchaseStatus>();
    for (const row of purchases) {
      if (row.status !== 'PENDING' && row.status !== 'PAID') continue;
      purchaseMap.set(row.id, row.status);
    }
    const links = await this.purchasePackages.findByPurchaseIds([...purchaseMap.keys()]);
    const packageStatus = new Map<number, PurchaseStatus>();
    for (const row of links) {
      const state = purchaseMap.get(row.purchaseId);
      if (!state) continue;
      const existing = packageStatus.get(row.packageId);
      if (existing === 'PAID') continue;
      if (!existing || state === 'PAID') packageStatus.set(row.packageId, state);
    }

    return packages.map((row) => ({
      ...row,
      purchaseStatus: packageStatus.get(row.id) ?? 'UNPAID',
    }));
  }

  async initiatePackagePurchase(input: {
    instructorId: number;
    packageIds: number[];
  }) {
    const ci = await this.ensureInstructor(input.instructorId);
    await this.ensureInstructorValid(ci);
    await this.bootstrapTrainingsForApprovedInstructor(ci.id);

    const uniquePackageIds = [...new Set(input.packageIds.filter((id) => Number.isInteger(id) && id > 0))];
    if (!uniquePackageIds.length) {
      throw new ErrorException('BAD_REQUEST', 'Select at least one package');
    }

    const packages = await this.catalog.getTrainingPackagesByIds(uniquePackageIds);
    if (packages.length !== uniquePackageIds.length) {
      throw new ErrorException('BAD_REQUEST', 'Invalid training package selection');
    }
    if (packages.some((row) => row.programId !== ci.programId)) {
      throw new ErrorException(
        'BAD_REQUEST',
        'Selected packages must belong to the instructor program',
      );
    }
    if (packages.some((row) => !row.isActive)) {
      throw new ErrorException('BAD_REQUEST', 'Selected packages are not active');
    }

    const sorted = [...packages].sort((a, b) => a.packageOrder - b.packageOrder);
    for (let i = 1; i < sorted.length; i += 1) {
      if (sorted[i].packageOrder !== sorted[i - 1].packageOrder + 1) {
        throw new ErrorException(
          'BAD_REQUEST',
          'Selected packages must be consecutive',
        );
      }
    }

    const previous = await this.purchases.findPendingOrPaidByInstructor(ci.id);
    const previousStatuses = new Map<number, PurchaseStatus>();
    for (const row of previous) {
      if (row.status === 'PENDING' || row.status === 'PAID') {
        previousStatuses.set(row.id, row.status);
      }
    }
    const previousLinks = await this.purchasePackages.findByPurchaseIds(
      [...previousStatuses.keys()],
    );
    const reservedOrders = new Set<number>();
    for (const link of previousLinks) {
      const status = previousStatuses.get(link.purchaseId);
      if (!status) continue;
      reservedOrders.add(link.packageOrder);
    }

    const maxReservedOrder = reservedOrders.size
      ? Math.max(...reservedOrders)
      : 0;
    if (sorted[0].packageOrder !== maxReservedOrder + 1) {
      throw new ErrorException(
        'BAD_REQUEST',
        'You can only purchase the next unpaid package(s)',
      );
    }
    for (let i = 1; i < sorted.length; i += 1) {
      if (sorted[i].packageOrder !== sorted[i - 1].packageOrder + 1) {
        throw new ErrorException(
          'BAD_REQUEST',
          'You can only purchase consecutive next unpaid packages',
        );
      }
    }
    for (const row of sorted) {
      if (reservedOrders.has(row.packageOrder)) {
        throw new ErrorException(
          'BAD_REQUEST',
          'One or more selected packages are already purchased or pending',
        );
      }
    }

    const totalAmount = sorted.reduce(
      (sum, row) => sum + Number(row.fee ?? 0),
      0,
    );
    if (totalAmount <= 0) {
      throw new ErrorException('BAD_REQUEST', 'Package amount must be greater than zero');
    }

    const purchase = await this.purchases.create({
      instructorId: ci.id,
      franchiseId: ci.franchiseId,
      programId: ci.programId,
      totalAmount,
      currency: 'INR',
      status: 'PENDING',
      paymentId: null,
      paymentInitiatedAt: new Date(),
      paidAt: null,
      metadata: null,
      createdBy: ci.id,
      updatedBy: ci.id,
    } as any);

    await this.purchasePackages.bulkCreateRows(
      sorted.map((row) => ({
        purchaseId: purchase.id,
        packageId: row.id,
        packageOrder: row.packageOrder,
        packageCode: row.code,
        packageName: row.name,
        packageFee: row.fee,
        trainingLevelIds: row.trainingLevelIds ?? [],
      })) as any,
    );

    const payment = await this.billing.initiateCourseInstructorTrainingPayment({
      courseInstructorId: ci.id,
      franchiseId: ci.franchiseId,
      amount: totalAmount,
      packagePurchaseId: purchase.id,
      packageIds: sorted.map((row) => row.id),
    });

    await this.purchases.update(
      { id: purchase.id } as any,
      {
        paymentId: payment.paymentId,
        paymentInitiatedAt: new Date(),
      } as any,
    );

    return {
      purchaseId: purchase.id,
      packageIds: sorted.map((row) => row.id),
      totalAmount,
      payment,
    };
  }

  async onPaymentCaptured(event: PaymentVerifiedEvent) {
    if (event.paymentType !== PaymentType.CI_TRAINING_FEE) return;

    if (event.ciTrainingPurchaseId != null) {
      const purchase = await this.purchases.findById(event.ciTrainingPurchaseId);
      if (!purchase) return;
      if (purchase.status === 'PAID') return;

      const links = await this.purchasePackages.findByPurchaseId(purchase.id);
      const levelIds = [...new Set(
        links.flatMap((row) => (Array.isArray(row.trainingLevelIds) ? row.trainingLevelIds : [])),
      )];
      if (!levelIds.length) return;

      const trainings = await this.trainings.findAll({
        where: {
          instructorId: purchase.instructorId,
          trainingLevelId: { [Op.in]: levelIds },
        } as any,
      } as any);
      if (!trainings.length) return;

      await this.trainings.update(
        { id: { [Op.in]: trainings.map((row) => row.id) } } as any,
        { paid: true } as any,
      );

      await this.fees.bulkCreateFees(
        trainings.map((row) => ({
          ciTrainingId: row.id,
          franchiseePaymentId: event.paymentId,
          amount: row.amount,
          paidAt: event.paidAt ?? new Date(),
        })) as any,
      );

      await this.purchases.update(
        { id: purchase.id } as any,
        {
          status: 'PAID',
          paymentId: event.paymentId,
          paidAt: event.paidAt ?? new Date(),
          updatedBy: purchase.instructorId,
        } as any,
      );

      await this.evaluateProgressAndAssign(purchase.instructorId);
      return;
    }

    const trainingIds = event.ciTrainingIds ?? [];
    if (!trainingIds.length) return;
    await this.trainings.update(
      { id: { [Op.in]: trainingIds } } as any,
      { paid: true } as any,
    );
    const first = await this.trainings.findById(trainingIds[0]);
    if (!first) return;
    await this.evaluateProgressAndAssign(first.instructorId);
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
    const region = (input.region ?? input.admin.state ?? '').trim();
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

    await this.assignWaitingForSession(row.id);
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
    const nextRegion = (patch.region ?? row.region).trim();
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

    const updated = await this.sessions.findById(sessionId);
    if (updated && updated.isActive && updated.sessionDate >= this.day()) {
      await this.assignWaitingForSession(sessionId);
    }
    return updated;
  }

  async reassignAssignment(input: {
    assignmentId: number;
    targetSessionId: number;
    admin: AdminJwtPayload;
  }) {
    const assignment = await this.assignments.findById(input.assignmentId);
    if (!assignment) throw new ErrorException('NOT_FOUND', 'Assignment not found');
    if (assignment.status === 'COMPLETED') {
      throw new ErrorException(
        'INVALID_STATE',
        'Completed assignment cannot be reassigned',
      );
    }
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
    if (assignment.status !== 'ASSIGNED') {
      throw new ErrorException('INVALID_STATE', 'Assignment is not active');
    }
    this.assertStaffAdminRegion(input.admin, assignment.region);

    const training = await this.trainings.findById(assignment.trainingId);
    if (!training) throw new ErrorException('NOT_FOUND', 'Training not found');
    if (training.isCompleted) {
      throw new ErrorException('INVALID_STATE', 'Training already completed');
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

    const passTheory = Number(input.theoryMarks) >= Number(level.theoryPassMark ?? 0);
    const passPractical = !practicalRequired
      ? true
      : Number(input.practicalMarks) >= Number(level.practicalPassMark ?? 0);
    const passed = passTheory && passPractical;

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
      );

      const graduation = await this.graduations.findOne({
        instructorId: training.instructorId,
        trainingLevelId: training.trainingLevelId,
      } as any);
      if (graduation) {
        await this.graduations.update(
          { id: graduation.id } as any,
          {
            marks: input.theoryMarks,
            graduationDate: this.day(),
            approvedBy: input.admin.sub,
            notes: input.notes ?? null,
          } as any,
        );
      } else {
        await this.graduations.create({
          instructorId: training.instructorId,
          trainingLevelId: training.trainingLevelId,
          marks: input.theoryMarks,
          graduationDate: this.day(),
          notes: input.notes ?? null,
          approvedBy: input.admin.sub,
        } as any);
      }

      await this.evaluateProgressAndAssign(training.instructorId);
    } else {
      await this.assignTrainingToSessionOrWaiting(training, input.admin.sub);
    }

    return this.assignments.findById(assignment.id);
  }

  async getTrainingProgress(instructorId: number) {
    await this.ensureInstructor(instructorId);
    const [trainings, assignments, purchases] = await Promise.all([
      this.getTrainingsOrdered(instructorId),
      this.assignments.listByInstructor(instructorId),
      this.purchases.listByInstructor(instructorId),
    ]);

    const latestByTraining = new Map<number, any>();
    for (const assignment of assignments) {
      latestByTraining.set(assignment.trainingId, assignment);
    }

    const levelMap = new Map<number, any>();
    for (const row of trainings) {
      if (!levelMap.has(row.trainingLevelId)) {
        // eslint-disable-next-line no-await-in-loop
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
      purchases: purchases.map((row) => row.get({ plain: true })),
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
    const next = this.findNextEligibleTraining(trainings);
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

  async getActiveTrainingLevel(ciId: number) {
    const row = await this.trainings.findOne({
      instructorId: ciId,
      isActive: true,
      isCompleted: false,
    } as any);
    if (!row) return null;
    return this.catalog.findTrainingLevelById(row.trainingLevelId);
  }

  async findNextCompletableTrainingId(instructorId: number) {
    const rows = await this.getTrainingsOrdered(instructorId);
    const next = this.findNextEligibleTraining(rows);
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
