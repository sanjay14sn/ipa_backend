import { Injectable } from '@nestjs/common';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { TransactionService } from '@infra/database/transaction.service';
import { EventPublisher } from '@shared/events/event-publisher';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  CourseInstructorApprovedEvent,
  CourseInstructorCredentialsIssuedEvent,
} from '@shared/events/domain-events.classes';
import { ErrorException } from '@shared/errors/error-exception';
import { CiStatus } from '@shared/enums/domain.enums';
import { buildCiCode } from '@shared/ids/entity-codes';
import { resolveStateCode } from '@shared/ids/state-district-codes';
import { CounterRepository } from '@shared/ids/counter.repository';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { CourseInstructorRepository } from '@course-instructor/infrastructure/repositories/course-instructor.repository';
import { AgreementsService } from '@contracting/application/services/agreements.service';
import { CiTerms } from '@contracting/domain/value-objects/agreement-terms';
import { AgreementKind } from '@shared/enums/domain.enums';
import { CITrainingService } from '@ci-training/application/services/ci-training.service';
import { FranchiseNetworkReadFacade } from '@franchise-network/application/services/franchise-network-read.facade';
import { AcademicCatalogReadFacade } from '@academic-catalog/application/services/academic-catalog-read.facade';
import { ReceivablesReadFacade } from '@receivables/application/services/receivables-read.facade';
import {
  SetupExistingCIDto,
  SetupExistingCIResult,
} from '../dto/setup-existing-ci.dto';

/** Wire subset of the plan items captured inside the setup transaction. */
type CreatedPlanItem = {
  id: number;
  sortOrder: number;
  status: string;
  metadata: Record<string, unknown> | null;
};

@Injectable()
export class AdminCISetupService {
  constructor(
    private readonly franchiseReads: FranchiseNetworkReadFacade,
    private readonly ciRepo: CourseInstructorRepository,
    private readonly agreements: AgreementsService,
    private readonly ciTraining: CITrainingService,
    private readonly catalog: AcademicCatalogReadFacade,
    private readonly receivablesReads: ReceivablesReadFacade,
    private readonly events: EventPublisher,
    private readonly outbox: OutboxPublisherService,
    private readonly transactions: TransactionService,
    private readonly counters: CounterRepository,
  ) {}

  async setupExisting(
    dto: SetupExistingCIDto,
    admin: AdminJwtPayload,
  ): Promise<SetupExistingCIResult> {
    // ----- Pre-transaction validation -----
    const franchise = await this.franchiseReads.findById(dto.franchiseId);
    if (!franchise) {
      throw new ErrorException('NOT_FOUND', 'Franchise not found');
    }

    const program = await this.catalog.findProgramById(dto.programId);
    if (!program.code?.trim()) {
      throw new ErrorException('BAD_REQUEST', `Program ${dto.programId} has no code — set Program.code first`);
    }
    const programCode = program.code.trim();

    const today = new Date().toISOString().slice(0, 10);
    if (dto.agreementSignedAt > today) {
      throw new ErrorException(
        'BAD_REQUEST',
        'agreementSignedAt cannot be in the future',
      );
    }

    if (dto.completedThrough != null) {
      const programLevels = await this.catalog.findTrainingLevelsByProgram(dto.programId);
      if (!programLevels.length) {
        throw new ErrorException('BAD_REQUEST', 'Program has no training levels');
      }
      const maxDisplayOrder = Math.max(...programLevels.map((l: any) => l.displayOrder));
      if (dto.completedThrough < 1 || dto.completedThrough > maxDisplayOrder) {
        throw new ErrorException(
          'BAD_REQUEST',
          `completedThrough (${dto.completedThrough}) is outside the program's level range 1..${maxDisplayOrder}`,
        );
      }
    }

    const franchiseeId = (franchise as any).franchiseeId as number | undefined;
    if (franchiseeId == null) {
      throw new ErrorException(
        'BAD_REQUEST',
        'Selected franchise has no franchisee assigned',
      );
    }

    const email = dto.ci.email.trim().toLowerCase();

    // ----- Transaction -----
    let pendingCredentialsEvent: CourseInstructorCredentialsIssuedEvent | null = null;
    let pendingApprovedEvent: CourseInstructorApprovedEvent | null = null;
    let createdPlanItems: CreatedPlanItem[] = [];

    const result = await this.transactions.run(async (t) => {
      // 1. Create the CI directly in Active state
      // programCode already resolved in pre-transaction section above

      // Resolve state code from the franchise's stateCode field (already computed in Task 3)
      const franchiseStateCode = (franchise as any).stateCode as string | null;
      const stateCode = franchiseStateCode ?? resolveStateCode((franchise as any).state as string);

      // Allocate CI roll number
      const rollSeq = await this.counters.allocate('ci:program-state', `${programCode}/${stateCode}`, t);
      const instructorCode = buildCiCode({ programCode, stateCode, rollNo: rollSeq });

      const created = await this.ciRepo.create(
        {
          instructorCode,
          franchiseId: dto.franchiseId,
          programId: dto.programId,
          programCode,
          stateCode,
          rollSeq,
          name: dto.ci.name.trim(),
          dob: dto.ci.dob,
          phone: dto.ci.phone.trim(),
          email,
          address: dto.ci.address.trim(),
          city: dto.ci.city.trim(),
          bloodGroup: dto.ci.bloodGroup,
          education: dto.ci.education.trim(),
          occupation: dto.ci.occupation.trim(),
          reference: dto.ci.reference.trim(),
          // Onboarding workflow state; operational standing (valid/expired/void)
          // is derived from the back-signed CI agreement created below.
          status: CiStatus.Approved,
          createdBy: admin.sub,
        } as any,
        { transaction: t },
      );
      const instructorId = (created as any).id as number;

      // 2. Back-sign the CI agreement via entity transitions (creates APPROVED,
      //    signs both parties at the historical date), then promote to ACTIVE.
      const agreement = await this.agreements.createBackSignedAgreement(
        {
          kind: AgreementKind.CI,
          franchiseId: dto.franchiseId,
          franchiseeId,
          programId: dto.programId,
          courseInstructorId: instructorId,
          title: `Course Instructor Agreement ${instructorCode}`,
          terms: {
            version: 1,
            ciShare: null,
            trainingPlan: (dto.receivables ?? []).map((r, i) => ({
              order: i + 1,
              label: r.label?.trim() || `Receivable ${i + 1}`,
              levelFrom: r.levelFrom,
              levelTo: r.levelTo,
              fee: r.fee,
              trainingLevelIds: [],
            })),
          },
          tenure: dto.tenure,
          signedAt: new Date(dto.agreementSignedAt),
          createdBy: admin.sub,
        },
        t,
      );
      await this.agreements.activateBackfilled(
        agreement.id,
        t,
        new Date(dto.agreementSignedAt),
      );

      // 2b. Build the receivable plan from the agreement's trainingPlan terms
      //     inside the same transaction (the ISSUED event carries backfill=true,
      //     so no plan is auto-created by the issuance listener). The agreement
      //     row is uncommitted, so hand createPlanFromTerms the flat record
      //     shape inline instead of re-reading it.
      const ciTerms = agreement.terms as CiTerms;
      if (ciTerms.trainingPlan?.length) {
        const plan = await this.receivablesReads.createPlanFromTerms(
          {
            id: agreement.id,
            kind: agreement.kind,
            origin: agreement.origin,
            status: agreement.status,
            franchiseId: agreement.franchiseId,
            franchiseeId: agreement.franchiseeId,
            programId: agreement.programId,
            courseInstructorId: agreement.courseInstructorId,
            trainingPlan: ciTerms.trainingPlan,
            installment: null,
            franchiseFee: null,
            installmentMonths: null,
            downPayment: null,
            gstFranchiseFee: null,
          } as Parameters<ReceivablesReadFacade['createPlanFromTerms']>[0],
          { transaction: t },
        );
        createdPlanItems = (plan?.items ?? []).map((item) => ({
          id: item.id,
          sortOrder: item.sortOrder,
          status: item.status,
          metadata: item.metadata ?? null,
        }));
      }

      // 3. Issue credentials (temp password, bcrypt-hashed, stored directly on CI row)
      const plainPassword = randomBytes(8).toString('hex');
      const passwordHash = await bcrypt.hash(plainPassword, 10);
      await this.ciRepo.update(
        { id: instructorId } as any,
        {
          password: passwordHash,
          credentialsIssuedAt: new Date(),
          isActive: true,
          updatedBy: admin.sub,
        } as any,
        { transaction: t },
      );
      pendingCredentialsEvent = new CourseInstructorCredentialsIssuedEvent(
        instructorId,
        instructorCode,
        email,
        plainPassword,
        true,
      );

      pendingApprovedEvent = new CourseInstructorApprovedEvent(
        instructorId,
        instructorCode,
        dto.ci.name.trim(),
        email,
        dto.franchiseId,
        franchiseeId,
        dto.programId,
        dto.tenure,
      );

      return {
        courseInstructorId: instructorId,
        instructorCode,
        agreementId: agreement.id,
      };
    });

    // ----- Post-commit event publishing -----
    if (pendingCredentialsEvent) {
      await this.events.publish(
        DomainEvent.COURSE_INSTRUCTOR_CREDENTIALS_ISSUED,
        pendingCredentialsEvent,
      );
    }
    if (pendingApprovedEvent) {
      await this.outbox.publish({
        eventName: DomainEvent.COURSE_INSTRUCTOR_APPROVED,
        aggregateName: 'course-instructor',
        aggregateId: result.courseInstructorId,
        payload: pendingApprovedEvent as unknown as Record<string, unknown>,
      });
    }

    // ----- Post-commit receivable settlement (historical back-fill) -----
    // The plan itself was created inside the transaction; settlements run here
    // because recordManualPayment opens its own transaction and its
    // ITEM_SETTLED emission drives the ci-training unlock listener, which
    // needs the committed CI row. dto.receivables[i] maps to the plan item
    // with sortOrder === i + 1.
    if (dto.receivables?.length && createdPlanItems.length) {
      for (let i = 0; i < dto.receivables.length; i++) {
        const item = createdPlanItems.find((it) => it.sortOrder === i + 1);
        if (!item) continue;
        if (item.status === 'waived') {
          // Zero-fee rows are born waived; their ITEM_SETTLED fired inside the
          // transaction, before the CI row was visible to the unlock listener.
          // Unlock directly instead (idempotent).
          await this.ciTraining.unlockLevelsFromSettlement({
            courseInstructorId: result.courseInstructorId,
            receivableItemId: item.id,
            metadata: item.metadata as {
              levelFrom?: number;
              levelTo?: number;
            } | null,
          });
          continue;
        }
        if (dto.receivables[i].paid) {
          // Real money trail: billing payment row + item settlement +
          // ITEM_SETTLED (unlocks the covered levels via the new listener).
          await this.receivablesReads.recordManualPayment({
            itemId: item.id,
            paidAt: new Date(dto.agreementSignedAt),
            mode: 'admin-backfill',
            reference: null,
            adminId: admin.sub,
          });
        }
      }
    }

    if (dto.completedThrough != null) {
      await this.ciTraining.adminForceSetCompletion({
        instructorId: result.courseInstructorId,
        admin,
        completedThrough: dto.completedThrough,
      });
    }

    return result;
  }
}
