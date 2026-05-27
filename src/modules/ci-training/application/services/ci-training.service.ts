import { Injectable } from '@nestjs/common';
import { Op } from '@sequelize/core';
import { TransactionService } from '@infra/database/transaction.service';
import { AdminJwtPayload, FranchiseeJwtPayload } from '@infra/auth/auth.types';
import { CiStatus, OrderType, PaymentType } from '@shared/enums/domain.enums';
import {
  CourseInstructorApprovedEvent,
  OrderManagementOrderCancelledEvent,
  PaymentAbandonedEvent,
  PaymentVerifiedEvent,
} from '@shared/events/domain-events.classes';
import { ErrorException } from '@shared/errors/error-exception';
import { AcademicCatalogReadFacade } from '@academic-catalog/application/services/academic-catalog-read.facade';
import { BillingCommandFacade } from '@billing/application/facades/billing-command.facade';
import { ContractingReadFacade } from '@contracting/application/services/contracting-read.facade';
import { CourseInstructorReadFacade } from '@course-instructor/application/services/course-instructor-read.facade';
import { CourseInstructorRepository } from '@course-instructor/infrastructure/repositories/course-instructor.repository';
import { FranchiseNetworkReadFacade } from '@franchise-network/application/services/franchise-network-read.facade';
import { CITrainingAssignmentRepository } from '../../infrastructure/repositories/ci-training-assignment.repository';
import { CITrainingPackageAssignmentRepository } from '../../infrastructure/repositories/ci-training-package-assignment.repository';
import { CITrainingPackageLevelRepository } from '../../infrastructure/repositories/ci-training-package-level.repository';
import { CITrainingPurchasePackageRepository } from '../../infrastructure/repositories/ci-training-purchase-package.repository';
import { CITrainingPurchaseRepository } from '../../infrastructure/repositories/ci-training-purchase.repository';
import { CITrainingRepository } from '../../infrastructure/repositories/ci-training.repository';
import type { CITraining } from '../../infrastructure/persistence/ci-training.model';
import { CITrainingSessionRepository } from '../../infrastructure/repositories/ci-training-session.repository';
import { CITrainingAssignmentEntity } from '../../domain/entities/ci-training-assignment.entity';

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
    private readonly packageLevels: CITrainingPackageLevelRepository,
    private readonly instructors: CourseInstructorReadFacade,
    private readonly ciRepo: CourseInstructorRepository,
    private readonly catalog: AcademicCatalogReadFacade,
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
      normalized.map(async (pkg) => {
        const created = await this.packageAssignments.create({
          instructorId: ci.id,
          franchiseId: ci.franchiseId,
          programId: ci.programId,
          name: pkg.name,
          code: pkg.code,
          description: pkg.description ?? null,
          packageOrder: pkg.packageOrder,
          fee: pkg.fee,
          currency: 'INR',
          isActive: true,
          assignedBy: input.adminId,
        } as any);
        await this.packageLevels.replacePackageLevels(
          created.id,
          pkg.trainingLevelIds.map((id, index) => ({
            trainingLevelId: id,
            displayOrder: index + 1,
          })),
        );
      }),
    );

    return this.bootstrapTrainingsForApprovedInstructor(ci.id);
  }

  async applyCompletionState(input: {
    instructorId: number;
    completedThrough: number | null;
    packagePaidFlags: Map<number, boolean>;
  }): Promise<void> {
    const packages = await this.packageAssignments.findActiveByInstructor(
      input.instructorId,
    );
    const packageOrderById = new Map(
      packages.map((p) => [p.id, p.packageOrder]),
    );
    const links = await this.packageLevels.findByPackages(
      packages.map((p) => p.id),
    );

    // Map trainingLevelId -> packageOrder
    const packageOrderByLevel = new Map<number, number>();
    for (const link of links) {
      const order = packageOrderById.get(link.packageId);
      if (order != null) packageOrderByLevel.set(link.trainingLevelId, order);
    }

    const trainings = await this.getTrainingsOrdered(input.instructorId);
    const updates = trainings.map((row) => {
      const packageOrder = packageOrderByLevel.get(row.trainingLevelId);
      const paid =
        packageOrder != null &&
        (input.packagePaidFlags.get(packageOrder) ?? false);
      const isCompleted =
        input.completedThrough != null &&
        row.displayOrder <= input.completedThrough;
      return {
        id: row.id,
        paid: isCompleted ? true : paid,
        isCompleted,
        marks: isCompleted ? 80 : null,
      };
    });

    await this.trainings.bulkUpdateCompletionState(updates);
    await this.evaluateProgressAndAssign(input.instructorId);
  }

  async editCompletionStateByAdmin(input: {
    instructorId: number;
    admin: AdminJwtPayload;
    completedThrough: number | null;
    packagePaidFlags: { packageOrder: number; paid: boolean }[];
  }): Promise<void> {
    const ci = await this.ensureInstructor(input.instructorId);
    await this.assertStaffAdminRegion(input.admin, await this.getInstructorRegion(ci));

    const programLevels = await this.catalog.findTrainingLevelsByProgram(ci.programId);
    if (!programLevels.length) {
      throw new ErrorException(
        'BAD_REQUEST',
        'Program has no training levels',
      );
    }
    const levelById = new Map(programLevels.map((l: any) => [l.id, l]));
    const maxDisplayOrder = Math.max(
      ...programLevels.map((l: any) => l.displayOrder),
    );
    if (input.completedThrough != null) {
      if (input.completedThrough < 1 || input.completedThrough > maxDisplayOrder) {
        throw new ErrorException(
          'BAD_REQUEST',
          `completedThrough (${input.completedThrough}) is outside the program's level range 1..${maxDisplayOrder}`,
        );
      }
    }

    const packages = await this.packageAssignments.findActiveByInstructor(
      input.instructorId,
    );
    const packageByOrder = new Map(packages.map((p) => [p.packageOrder, p]));
    const levelLinks = await this.packageLevels.findByPackages(
      packages.map((p) => p.id),
    );
    const levelsByPackageId = new Map<number, number[]>();
    for (const link of levelLinks) {
      const list = levelsByPackageId.get(link.packageId) ?? [];
      list.push(link.trainingLevelId);
      levelsByPackageId.set(link.packageId, list);
    }

    const trainings = await this.getTrainingsOrdered(input.instructorId);
    const paidByLevelId = new Map<number, boolean>();
    for (const row of trainings) {
      paidByLevelId.set(row.trainingLevelId, row.paid);
    }
    const currentlyPaidOrders = new Set<number>();
    for (const pkg of packages) {
      const levelIds = levelsByPackageId.get(pkg.id) ?? [];
      if (
        levelIds.length > 0 &&
        levelIds.every((id) => paidByLevelId.get(id) === true)
      ) {
        currentlyPaidOrders.add(pkg.packageOrder);
      }
    }

    const incomingByOrder = new Map<number, boolean>();
    for (const flag of input.packagePaidFlags) {
      if (!packageByOrder.has(flag.packageOrder)) {
        throw new ErrorException(
          'BAD_REQUEST',
          `Package order ${flag.packageOrder} not found for instructor`,
        );
      }
      if (currentlyPaidOrders.has(flag.packageOrder) && flag.paid === false) {
        throw new ErrorException(
          'INVALID_STATE',
          `Cannot un-mark package ${flag.packageOrder} as paid`,
        );
      }
      incomingByOrder.set(flag.packageOrder, flag.paid);
    }
    for (const order of currentlyPaidOrders) {
      if (!incomingByOrder.has(order)) incomingByOrder.set(order, true);
    }

    if (input.completedThrough != null) {
      for (const pkg of packages) {
        const levelIds = levelsByPackageId.get(pkg.id) ?? [];
        const containsCompleted = levelIds.some((id) => {
          const level = levelById.get(id) as { displayOrder: number } | undefined;
          return level != null && level.displayOrder <= input.completedThrough!;
        });
        if (containsCompleted && !incomingByOrder.get(pkg.packageOrder)) {
          throw new ErrorException(
            'BAD_REQUEST',
            `Package "${pkg.name}" contains completed levels and must be marked paid`,
          );
        }
      }
    }

    await this.applyCompletionState({
      instructorId: input.instructorId,
      completedThrough: input.completedThrough,
      packagePaidFlags: incomingByOrder,
    });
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
            isActive: true,
            assignedBy: input.admin.sub,
          } as any,
        );
        await this.packageLevels.replacePackageLevels(
          existingRow.id,
          pkg.trainingLevelIds.map((id, index) => ({
            trainingLevelId: id,
            displayOrder: index + 1,
          })),
        );
        continue;
      }

      const created = await this.packageAssignments.create({
        instructorId: ci.id,
        franchiseId: ci.franchiseId,
        programId: ci.programId,
        name: pkg.name,
        code: pkg.code,
        description: pkg.description ?? null,
        packageOrder: pkg.packageOrder,
        fee: pkg.fee,
        currency: 'INR',
        isActive: true,
        assignedBy: input.admin.sub,
      } as any);
      await this.packageLevels.replacePackageLevels(
        created.id,
        pkg.trainingLevelIds.map((id, index) => ({
          trainingLevelId: id,
          displayOrder: index + 1,
        })),
      );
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
    if (!assignments.length) return [];
    const pkgLevels = await this.packageLevels.findByPackages(
      assignments.map((pkg) => pkg.id),
    );
    const assignedLevelIds = [...new Set(pkgLevels.map((pl) => pl.trainingLevelId))];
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

    const pkgIds = packages.map((row) => row.id);
    const pkgLevelRows = await this.packageLevels.findByPackages(pkgIds);
    const levelsByPkg = new Map<number, number[]>();
    for (const pl of pkgLevelRows) {
      const list = levelsByPkg.get(pl.packageId) ?? [];
      list.push(pl.trainingLevelId);
      levelsByPkg.set(pl.packageId, list);
    }

    const purchases = await this.purchases.findPendingOrPaidByInstructor(instructorId);
    const purchaseMap = new Map<number, PurchaseStatus>();
    for (const row of purchases) {
      if (row.status !== 'PENDING' && row.status !== 'PAID') continue;
      purchaseMap.set(row.id, row.status);
    }
    const links = await this.purchasePackages.findByPurchaseIds([...purchaseMap.keys()]);
    const packageStatus = new Map<number, PurchaseStatus>();
    for (const row of links) {
      if (row.packageId == null) continue;
      const state = purchaseMap.get(row.purchaseId);
      if (!state) continue;
      const existing = packageStatus.get(row.packageId);
      if (existing === 'PAID') continue;
      if (!existing || state === 'PAID') {
        packageStatus.set(row.packageId, state);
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
        trainingLevelIds: levelsByPkg.get(row.id) ?? [],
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

    const pkgLevelRows = await this.packageLevels.findByPackages(
      sorted.map((row) => row.id),
    );
    const levelsByPkg = new Map<number, number[]>();
    for (const pl of pkgLevelRows) {
      const list = levelsByPkg.get(pl.packageId) ?? [];
      list.push(pl.trainingLevelId);
      levelsByPkg.set(pl.packageId, list);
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
        trainingLevelIds: levelsByPkg.get(row.id) ?? [],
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
      let instructorId: number | null = null;

      await this.transactions.run(async (t) => {
        const purchase = await this.purchases.findByIdForUpdate(event.ciTrainingPurchaseId!, t);
        if (!purchase) return;
        if (purchase.status === 'PAID') return;

        const existingPaid = await this.purchases.findAll({
          where: { instructorId: purchase.instructorId, status: 'PAID' } as any,
        } as any);
        const isFirstPurchase = existingPaid.length === 0;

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

        if (isFirstPurchase) {
          const ci = await this.ciRepo.findById(purchase.instructorId);
          const activatableStatuses: string[] = [CiStatus.Approved, CiStatus.Payment, CiStatus.Training];
          if (ci && activatableStatuses.includes(ci.status)) {
            await this.ciRepo.update(
              { id: purchase.instructorId } as any,
              { status: CiStatus.Active } as any,
            );
          }
        }

        instructorId = purchase.instructorId;
      });

      if (instructorId != null) await this.evaluateProgressAndAssign(instructorId);
      return;
    }
  }

  /**
   * When a CI training payment is abandoned/cancelled/failed at the gateway,
   * release the linked purchase row so the CI can retry from the packages page.
   */
  async onPaymentAbandoned(event: PaymentAbandonedEvent) {
    if (event.paymentType !== PaymentType.CI_TRAINING_FEE) return;
    if (event.ciTrainingPurchaseId == null) return;

    await this.transactions.run(async (t) => {
      const purchase = await this.purchases.findByIdForUpdate(
        event.ciTrainingPurchaseId!,
        t,
      );
      if (!purchase) return;
      if (purchase.status !== 'PENDING') return;

      await this.purchases.update(
        { id: purchase.id } as any,
        {
          status: 'FAILED',
          metadata: {
            ...(purchase.metadata ?? {}),
            abandonedPaymentId: event.paymentId,
            abandonedAt: new Date().toISOString(),
            abandonNote: event.note,
          },
        } as any,
      );
    });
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

  async listWaitingForSession(sessionId: number, franchisee: FranchiseeJwtPayload) {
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

    const waiting = await this.assignments.findWaitingByRegionAndLevel(
      region,
      session.trainingLevelId,
    );

    return Promise.all(
      waiting.map(async (assignment) => {
        const row =
          typeof (assignment as any).get === 'function'
            ? (assignment as any).get({ plain: true })
            : assignment;
        const instructor = await this.instructors.findById(row.instructorId);
        const franchise2 = instructor?.franchiseId
          ? await this.franchiseReads.findById(instructor.franchiseId)
          : null;
        return {
          assignmentId: row.id,
          instructorId: row.instructorId,
          instructorName: instructor?.name ?? null,
          instructorCode: instructor?.instructorCode ?? null,
          franchiseName: franchise2?.name ?? null,
          region: row.region,
          trainingLevelId: row.trainingLevelId,
        };
      }),
    );
  }

  async listSessionAssignmentsForFranchisee(
    sessionId: number,
    franchisee: FranchiseeJwtPayload,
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

    const assignments = await this.assignments.listBySession(sessionId);
    const activeRows = assignments.filter((assignment) => {
      const row =
        typeof (assignment as any).get === 'function'
          ? (assignment as any).get({ plain: true })
          : assignment;
      return row.status === 'ASSIGNED' || row.status === 'COMPLETED';
    });

    return Promise.all(
      activeRows.map(async (assignment) => {
        const row =
          typeof (assignment as any).get === 'function'
            ? (assignment as any).get({ plain: true })
            : assignment;
        const instructor = await this.instructors.findById(row.instructorId);
        const franchise2 = instructor?.franchiseId
          ? await this.franchiseReads.findById(instructor.franchiseId)
          : null;
        return {
          assignmentId: row.id,
          instructorId: row.instructorId,
          instructorName: instructor?.name ?? null,
          instructorCode: instructor?.instructorCode ?? null,
          franchiseName: franchise2?.name ?? null,
          region: row.region,
          trainingLevelId: row.trainingLevelId,
          status: row.status as 'ASSIGNED' | 'COMPLETED',
        };
      }),
    );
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
      if (!ci) { skipped++; continue; }
      const valid = await this.contracting.isCourseInstructorCurrentlyValid(ci.id);
      if (!valid) { skipped++; continue; }

      const all = await this.getTrainingsOrdered(assignment.instructorId);
      const next = this.findNextEligibleTraining(all);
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
