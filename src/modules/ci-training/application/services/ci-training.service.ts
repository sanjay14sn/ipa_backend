import { Injectable } from '@nestjs/common';
import { Op } from '@sequelize/core';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { OrderType, PaymentType } from '@shared/enums/domain.enums';
import {
  CourseInstructorApprovedEvent,
  OrderManagementOrderCancelledEvent,
  PaymentVerifiedEvent,
} from '@shared/events/domain-events.classes';
import { ErrorException } from '@shared/errors/error-exception';
import { AcademicCatalogReadFacade } from '@academic-catalog/application/services/academic-catalog-read.facade';
import { BillingCommandFacade } from '@billing/application/facades/billing-command.facade';
import { ContractingReadFacade } from '@contracting/application/services/contracting-read.facade';
import { CourseInstructorReadFacade } from '@course-instructor/application/services/course-instructor-read.facade';
import { FranchiseNetworkReadFacade } from '@franchise-network/application/services/franchise-network-read.facade';
import { CITrainingAssignmentRepository } from '../../infrastructure/repositories/ci-training-assignment.repository';
import { CITrainingPackageAssignmentRepository } from '../../infrastructure/repositories/ci-training-package-assignment.repository';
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

type ApprovalPackageInput = {
  name: string;
  code: string;
  description?: string;
  packageOrder: number;
  fee: number;
  trainingLevelIds: number[];
};

@Injectable()
export class CITrainingService {
  constructor(
    private readonly trainings: CITrainingRepository,
    private readonly assignments: CITrainingAssignmentRepository,
    private readonly sessions: CITrainingSessionRepository,
    private readonly purchases: CITrainingPurchaseRepository,
    private readonly purchasePackages: CITrainingPurchasePackageRepository,
    private readonly packageAssignments: CITrainingPackageAssignmentRepository,
    private readonly instructors: CourseInstructorReadFacade,
    private readonly catalog: AcademicCatalogReadFacade,
    private readonly contracting: ContractingReadFacade,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
    private readonly billing: BillingCommandFacade,
  ) {}

  private day(date: Date = new Date()) {
    return date.toISOString().slice(0, 10);
  }

  private normalizeRegion(region: string) {
    return region.trim().toLowerCase();
  }

  private canonicalizeRegion(region: string, admin: AdminJwtPayload) {
    const trimmed = region.trim();
    const adminRegion = admin.state?.trim();
    if (
      adminRegion &&
      this.normalizeRegion(adminRegion) === this.normalizeRegion(trimmed)
    ) {
      return adminRegion;
    }
    return trimmed;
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

  private normalizeLevelIds(levelIds: number[]) {
    return [
      ...new Set(
        levelIds
          .map((id) => Number(id))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    ];
  }

  private async validateApprovalPackages(
    ci: CIModel,
    packages: ApprovalPackageInput[],
  ) {
    if (!packages.length) {
      throw new ErrorException(
        'BAD_REQUEST',
        'At least one CI training package is required',
      );
    }

    const validLevels = await this.catalog.findTrainingLevelsByProgram(ci.programId);
    if (!validLevels.length) {
      throw new ErrorException(
        'BAD_REQUEST',
        'This program has no CI training levels to package',
      );
    }
    const validById = new Map(validLevels.map((level) => [level.id, level]));

    const orderSet = new Set<number>();
    const codeSet = new Set<string>();
    const usedLevels = new Set<number>();
    const normalized: ApprovalPackageInput[] = [];

    for (const pkg of packages) {
      const name = pkg.name?.trim();
      const code = pkg.code?.trim();
      const packageOrder = Number(pkg.packageOrder);
      const fee = Number(pkg.fee);

      if (!name || !code) {
        throw new ErrorException(
          'BAD_REQUEST',
          'Each package requires a valid name and code',
        );
      }
      if (!Number.isInteger(packageOrder) || packageOrder <= 0) {
        throw new ErrorException(
          'BAD_REQUEST',
          'Package order must be a positive integer',
        );
      }
      if (!Number.isFinite(fee) || fee < 0) {
        throw new ErrorException('BAD_REQUEST', 'Each package needs a valid fee');
      }
      if (orderSet.has(packageOrder)) {
        throw new ErrorException(
          'BAD_REQUEST',
          'Package order must be unique for this instructor',
        );
      }
      orderSet.add(packageOrder);

      const normalizedCode = code.toLowerCase();
      if (codeSet.has(normalizedCode)) {
        throw new ErrorException(
          'BAD_REQUEST',
          'Package code must be unique for this instructor',
        );
      }
      codeSet.add(normalizedCode);

      const levelIds = this.normalizeLevelIds(pkg.trainingLevelIds ?? []);
      if (!levelIds.length) {
        throw new ErrorException(
          'BAD_REQUEST',
          'Each package must include at least one training level',
        );
      }

      const levels = levelIds
        .map((id) => validById.get(id))
        .filter((level) => !!level)
        .sort((a, b) =>
          a.displayOrder === b.displayOrder
            ? a.id - b.id
            : a.displayOrder - b.displayOrder,
        );

      if (levels.length !== levelIds.length) {
        throw new ErrorException(
          'BAD_REQUEST',
          'Package levels must belong to the instructor program',
        );
      }

      for (let i = 1; i < levels.length; i += 1) {
        if (levels[i].displayOrder !== levels[i - 1].displayOrder + 1) {
          throw new ErrorException(
            'BAD_REQUEST',
            'Package levels must be contiguous',
          );
        }
      }

      const sortedLevelIds = levels.map((level) => level.id);
      for (const levelId of sortedLevelIds) {
        if (usedLevels.has(levelId)) {
          throw new ErrorException(
            'BAD_REQUEST',
            'Training levels cannot overlap across packages for one instructor',
          );
        }
        usedLevels.add(levelId);
      }

      normalized.push({
        name,
        code,
        description: pkg.description?.trim() || undefined,
        packageOrder,
        fee,
        trainingLevelIds: sortedLevelIds,
      });
    }

    const requiredLevelIds = new Set(validLevels.map((level) => level.id));
    const missingLevelIds = [...requiredLevelIds].filter((id) => !usedLevels.has(id));
    if (missingLevelIds.length) {
      throw new ErrorException(
        'BAD_REQUEST',
        `All CI training levels must be included in packages. Missing level IDs: ${missingLevelIds.join(', ')}`,
      );
    }

    return normalized.sort((a, b) => a.packageOrder - b.packageOrder);
  }

  async assignPackagesForApprovedInstructor(input: {
    instructorId: number;
    adminId: number;
    packages: ApprovalPackageInput[];
  }) {
    const ci = await this.ensureInstructor(input.instructorId);
    const normalized = await this.validateApprovalPackages(ci, input.packages);

    const existing = await this.packageAssignments.findActiveByInstructor(ci.id);
    if (existing.length) {
      throw new ErrorException(
        'INVALID_STATE',
        'Training packages are already assigned to this instructor',
      );
    }

    await Promise.all(
      normalized.map((pkg) =>
        this.packageAssignments.create({
          instructorId: ci.id,
          franchiseId: ci.franchiseId,
          programId: ci.programId,
          name: pkg.name,
          code: pkg.code,
          description: pkg.description ?? null,
          packageOrder: pkg.packageOrder,
          fee: pkg.fee,
          currency: 'INR',
          trainingLevelIds: pkg.trainingLevelIds,
          isActive: true,
          assignedBy: input.adminId,
        } as any),
      ),
    );

    return this.bootstrapTrainingsForApprovedInstructor(ci.id);
  }

  async listTrainingPackagesForInstructorByAdmin(
    instructorId: number,
    admin: AdminJwtPayload,
  ) {
    const ci = await this.ensureInstructor(instructorId);
    await this.assertStaffAdminRegion(admin, await this.getInstructorRegion(ci));
    return this.listTrainingPackagesForInstructor(instructorId);
  }

  async upsertPackagesForInstructorByAdmin(input: {
    instructorId: number;
    admin: AdminJwtPayload;
    packages: ApprovalPackageInput[];
  }) {
    const ci = await this.ensureInstructor(input.instructorId);
    await this.assertStaffAdminRegion(input.admin, await this.getInstructorRegion(ci));
    const normalized = await this.validateApprovalPackages(ci, input.packages);

    const existing = await this.packageAssignments.findAllByInstructor(ci.id);
    const desiredOrders = new Set(normalized.map((pkg) => pkg.packageOrder));
    const stamp = Date.now();

    for (const row of existing) {
      if (desiredOrders.has(row.packageOrder)) continue;
      await this.packageAssignments.update(
        { id: row.id } as any,
        {
          isActive: false,
          packageOrder: -Math.abs(row.id),
          code: `ARCHIVED-${row.id}-${stamp}`,
        } as any,
      );
    }

    const rowsByOrder = new Map(
      existing
        .filter((row) => desiredOrders.has(row.packageOrder))
        .map((row) => [row.packageOrder, row]),
    );

    for (const row of rowsByOrder.values()) {
      await this.packageAssignments.update(
        { id: row.id } as any,
        {
          code: `TMP-${row.id}-${stamp}`,
        } as any,
      );
    }

    for (const pkg of normalized) {
      const existingRow = rowsByOrder.get(pkg.packageOrder);
      if (existingRow) {
        await this.packageAssignments.update(
          { id: existingRow.id } as any,
          {
            name: pkg.name,
            code: pkg.code,
            description: pkg.description ?? null,
            fee: pkg.fee,
            trainingLevelIds: pkg.trainingLevelIds,
            isActive: true,
            assignedBy: input.admin.sub,
          } as any,
        );
        continue;
      }

      await this.packageAssignments.create({
        instructorId: ci.id,
        franchiseId: ci.franchiseId,
        programId: ci.programId,
        name: pkg.name,
        code: pkg.code,
        description: pkg.description ?? null,
        packageOrder: pkg.packageOrder,
        fee: pkg.fee,
        currency: 'INR',
        trainingLevelIds: pkg.trainingLevelIds,
        isActive: true,
        assignedBy: input.admin.sub,
      } as any);
    }

    await this.bootstrapTrainingsForApprovedInstructor(ci.id);
    return this.listTrainingPackagesForInstructor(ci.id);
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

    const assignments = await this.packageAssignments.findActiveByInstructor(
      instructorId,
    );
    const assignedLevelIds = [
      ...new Set(assignments.flatMap((pkg) => pkg.trainingLevelIds ?? [])),
    ];
    if (!assignedLevelIds.length) return [];

    const levels = (await this.catalog.findTrainingLevelsByProgram(
      ci.programId,
    )).sort((a, b) =>
      a.displayOrder === b.displayOrder
        ? a.id - b.id
        : a.displayOrder - b.displayOrder,
    );
    if (!levels.length) return [];

    const requiredLevelIds = new Set(levels.map((level) => level.id));
    const missingLevelIds = [...requiredLevelIds].filter(
      (id) => !assignedLevelIds.includes(id),
    );
    if (missingLevelIds.length) {
      throw new ErrorException(
        'INVALID_STATE',
        `Instructor package assignments do not cover all CI training levels. Missing level IDs: ${missingLevelIds.join(', ')}`,
      );
    }

    const bootLevels = levels.filter((level) => assignedLevelIds.includes(level.id));
    await this.trainings.bulkCreateRows(
      bootLevels.map((level, index) => ({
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
    await this.ensureInstructor(instructorId);
    const packages = await this.packageAssignments.findActiveByInstructor(
      instructorId,
    );
    const purchases = await this.purchases.findPendingOrPaidByInstructor(instructorId);
    const purchaseMap = new Map<number, PurchaseStatus>();
    for (const row of purchases) {
      if (row.status !== 'PENDING' && row.status !== 'PAID') continue;
      purchaseMap.set(row.id, row.status);
    }
    const links = await this.purchasePackages.findByPurchaseIds([...purchaseMap.keys()]);
    const packageStatus = new Map<number, PurchaseStatus>();
    for (const row of links) {
      if (row.packageAssignmentId == null) continue;
      const state = purchaseMap.get(row.purchaseId);
      if (!state) continue;
      const existing = packageStatus.get(row.packageAssignmentId);
      if (existing === 'PAID') continue;
      if (!existing || state === 'PAID') {
        packageStatus.set(row.packageAssignmentId, state);
      }
    }

    return packages.map((row) => {
      const purchaseStatus = packageStatus.get(row.id) ?? 'UNPAID';
      return {
        id: row.id,
        programId: row.programId,
        name: row.name,
        code: row.code,
        description: row.description,
        packageOrder: row.packageOrder,
        fee: Number(row.fee ?? 0),
        currency: row.currency,
        isActive: row.isActive,
        trainingLevelIds: row.trainingLevelIds ?? [],
        purchaseStatus,
        isPurchased: purchaseStatus === 'PAID',
      };
    });
  }

  async initiatePackagePurchase(input: {
    instructorId: number;
    packageId: number;
  }) {
    const ci = await this.ensureInstructor(input.instructorId);
    await this.ensureInstructorValid(ci);
    await this.bootstrapTrainingsForApprovedInstructor(ci.id);
    const franchise = await this.franchiseReads.findById(ci.franchiseId);
    if (!franchise?.franchiseeId) {
      throw new ErrorException(
        'INVALID_STATE',
        'Instructor franchise owner not found for payment',
      );
    }

    const packageId = Number(input.packageId);
    const uniquePackageIds = Number.isInteger(packageId) && packageId > 0
      ? [packageId]
      : [];
    if (!uniquePackageIds.length) {
      throw new ErrorException('BAD_REQUEST', 'Select at least one package');
    }

    const packages = await this.packageAssignments.findByInstructorAndIds(
      ci.id,
      uniquePackageIds,
    );
    if (packages.length !== uniquePackageIds.length) {
      throw new ErrorException('BAD_REQUEST', 'Invalid training package selection');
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
        packageAssignmentId: row.id,
        packageOrder: row.packageOrder,
        packageCode: row.code,
        packageName: row.name,
        packageFee: row.fee,
        trainingLevelIds: row.trainingLevelIds ?? [],
      })) as any,
    );

    const payment = await this.billing.initiateCourseInstructorTrainingPayment({
      courseInstructorId: ci.id,
      franchiseeId: franchise.franchiseeId,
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
      packageId: sorted[0].id,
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
    if (assignment.status !== 'WAITING' && assignment.status !== 'ASSIGNED') {
      throw new ErrorException(
        'INVALID_STATE',
        'Only waiting or assigned attempts can be reassigned; create a new retake for failed attempts',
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
    if (event.orderType !== OrderType.CI_TRAINING) return;
    if (!event.instructorIds?.length) return;
    await CITraining.update(
      { materialsOrdered: false } as any,
      {
        where: {
          instructorId: event.instructorIds,
          isActive: true,
          isCompleted: false,
        } as any,
      },
    );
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
