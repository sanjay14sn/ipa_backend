import { Inject, Injectable } from "@nestjs/common";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { CiStatus } from "@shared/enums/domain.enums";
import {
  CiAdminScopeForbiddenError,
  CiAlreadyAttachedError,
  CiAlreadyHandlerError,
  CiAttachStartDateInvalidError,
  CiDeletionBlockedByAgreementsError,
  CiDeletionReferencedError,
  CiFranchiseTargetInvalidError,
  CiHandlerDetachError,
  CiNotApprovedError,
  CiNotAttachedError,
  CiNotFoundError,
  CiTargetFranchiseNotFoundError,
  CiTransferTenureRequiredError,
} from "../../course-instructor.errors";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  CourseInstructorFranchiseLinkEvent,
  CourseInstructorOwnershipTransferredEvent,
} from "@shared/events/domain-events.classes";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { isRestrictViolation } from "@shared/errors/restrict-violation";
import { TransactionService } from "@infra/database/transaction.service";
import { SESSION_STORE, SessionStore } from "@infra/auth/session-store";
import { sessionPrincipal } from "@infra/auth/session";
import { ProfilePhotoStorageService } from "@infra/uploads/profile-photo-storage.service";
import {
  FRANCHISE_READER,
  type FranchiseReader,
} from "@franchise-network/index-contracts";
import {
  CONTRACTING_READER,
  type ContractingReader,
} from "@contracting/index-contracts";
import { AgreementsService } from "@contracting/application/services/agreements.service";
import { CiAgreementViewService } from "@contracting/application/services/ci-agreement-view.service";
import { CourseInstructorRepository } from "../../infrastructure/repositories/course-instructor.repository";
import { CourseInstructorFranchiseRepository } from "../../infrastructure/repositories/course-instructor-franchise.repository";
import type { CourseInstructor } from "../../infrastructure/persistence/course-instructor.model";

export interface CiFranchisePanelRow {
  franchiseId: string;
  franchiseName: string | null;
  franchiseCode: string | null;
  isHandler: boolean;
  status: "ACTIVE" | "REMOVED";
  attachedAt: Date;
  agreement: { id: number; status: string; phase: string } | null;
}

/**
 * Multi-franchise CI administration: attach / detach / transfer-ownership
 * (docs/ci-multi-franchise/01-design.md). Membership rows are owned here;
 * agreements are issued/voided through AgreementsService (this module already
 * imports ContractingModule); receivable carry-over rides the void event —
 * no new module edges.
 *
 * Authorization: every operation is scoped by the CI's CURRENT HANDLER
 * franchise (same staff gate as the other admin CI ops). Agreement-level
 * void/issue calls therefore pass no adminScope of their own — the
 * orchestrator has already authorized, and the target franchise may lie
 * outside a staff admin's own region by design.
 */
@Injectable()
export class CiFranchiseAdminService {
  constructor(
    private readonly ciRepo: CourseInstructorRepository,
    private readonly membershipRepo: CourseInstructorFranchiseRepository,
    @Inject(FRANCHISE_READER)
    private readonly franchiseReads: FranchiseReader,
    @Inject(CONTRACTING_READER)
    private readonly contracting: ContractingReader,
    private readonly agreements: AgreementsService,
    private readonly ciAgreementViews: CiAgreementViewService,
    private readonly transactions: TransactionService,
    private readonly outbox: OutboxPublisherService,
    // Trailing on purpose: 63 spec files construct services positionally.
    @Inject(SESSION_STORE)
    private readonly sessions: SessionStore,
    private readonly photoStorage: ProfilePhotoStorageService,
  ) {}

  // ── shared guards ──────────────────────────────────────────────────────────

  private async getScopedInstructor(
    instructorId: number,
    admin: AdminJwtPayload,
  ): Promise<CourseInstructor> {
    const ci = await this.ciRepo.findById(instructorId);
    if (!ci) throw new CiNotFoundError();
    if (admin.adminRole !== "super") {
      const handler = await this.franchiseReads.findById(ci.franchiseId);
      if (!handler || handler.assignedAdminId !== admin.sub) {
        throw new CiAdminScopeForbiddenError();
      }
    }
    return ci;
  }

  /** Target-franchise preconditions shared by attach and transfer. */
  private async assertAttachableTarget(
    franchiseId: string,
    programId: number,
  ): Promise<{ franchiseeId: number; franchiseName: string | null }> {
    const franchise = await this.franchiseReads.findById(franchiseId);
    if (!franchise) throw new CiTargetFranchiseNotFoundError();
    const franchiseeId = (franchise as { franchiseeId?: number | null })
      .franchiseeId;
    if (franchiseeId == null) {
      throw new CiFranchiseTargetInvalidError("no-franchisee");
    }
    const hasProgram = await this.contracting.hasActiveAgreementForProgram(
      franchiseId,
      programId,
    );
    if (!hasProgram) {
      throw new CiFranchiseTargetInvalidError("no-program-agreement");
    }
    return {
      franchiseeId,
      franchiseName: (franchise as { name?: string | null }).name ?? null,
    };
  }

  // ── reads ──────────────────────────────────────────────────────────────────

  async listFranchises(
    instructorId: number,
    admin: AdminJwtPayload,
  ): Promise<CiFranchisePanelRow[]> {
    const ci = await this.getScopedInstructor(instructorId, admin);
    const [memberships, agreementByFranchise] = await Promise.all([
      this.membershipRepo.listActiveByInstructor(instructorId),
      this.ciAgreementViews.listFranchisePanelForInstructor(instructorId),
    ]);
    return memberships.map((m) => ({
      franchiseId: m.franchiseId,
      franchiseName: m.franchiseName,
      franchiseCode: m.franchiseCode,
      isHandler: m.franchiseId === ci.franchiseId,
      status: m.status,
      attachedAt: m.attachedAt,
      agreement: agreementByFranchise.get(m.franchiseId) ?? null,
    }));
  }

  // ── attach ─────────────────────────────────────────────────────────────────

  async attachFranchise(
    instructorId: number,
    input: {
      franchiseId: string;
      tenure: number;
      agreementStartDate?: string | null;
    },
    admin: AdminJwtPayload,
  ): Promise<{ agreementId: number }> {
    const ci = await this.getScopedInstructor(instructorId, admin);
    if (ci.status !== CiStatus.Approved) {
      throw new CiNotApprovedError("attached to a franchise");
    }
    // Back-fill start date: the CI already worked there — the agreement is
    // back-signed on this date instead of going through the portal sign flow.
    let startDate: Date | null = null;
    if (input.agreementStartDate) {
      startDate = new Date(input.agreementStartDate);
      if (Number.isNaN(startDate.getTime()) || startDate > new Date()) {
        throw new CiAttachStartDateInvalidError();
      }
    }
    const target = await this.assertAttachableTarget(
      input.franchiseId,
      ci.programId,
    );

    const alreadyAttached = await this.membershipRepo.isAttached(
      instructorId,
      input.franchiseId,
    );
    if (alreadyAttached) {
      // Self-healing crash window: membership committed but issuance never
      // ran. If a live agreement exists too, the attach is a genuine dup.
      const live =
        await this.agreements.getCurrentLiveCiAgreementForInstructorFranchise(
          instructorId,
          input.franchiseId,
        );
      if (live) {
        throw new CiAlreadyAttachedError();
      }
    } else {
      await this.transactions.run(async (t) => {
        await this.membershipRepo.attach(
          {
            instructorId,
            franchiseId: input.franchiseId,
            attachedBy: admin.sub,
          },
          { transaction: t },
        );
        await this.outbox.publish(
          {
            eventName: DomainEvent.COURSE_INSTRUCTOR_FRANCHISE_ATTACHED,
            aggregateName: "course-instructor",
            aggregateId: instructorId,
            payload: new CourseInstructorFranchiseLinkEvent(
              instructorId,
              ci.instructorCode,
              ci.name,
              input.franchiseId,
              target.franchiseName,
              admin.sub,
            ) as unknown as Record<string, unknown>,
            transaction: t,
          },
        );
      });
    }

    // With a start date: back-signed on that date and ACTIVE immediately
    // (the CI was already working there). Without: full sign flow — born
    // APPROVED, CI signs, franchisee countersigns, auto-activates. Neither
    // carries a trainingPlan — that stays on the handler agreement. Both are
    // idempotent per (CI, franchise), which is what makes the self-healing
    // re-attach above safe.
    const agreement = startDate
      ? await this.agreements.issueBackSignedCiAgreement({
          instructorId,
          instructorCode: ci.instructorCode,
          franchiseId: input.franchiseId,
          franchiseeId: target.franchiseeId,
          programId: ci.programId,
          tenure: input.tenure,
          signedAt: startDate,
          createdBy: admin.sub,
        })
      : await this.agreements.issueCiAgreement({
          instructorId,
          instructorCode: ci.instructorCode,
          franchiseId: input.franchiseId,
          franchiseeId: target.franchiseeId,
          programId: ci.programId,
          tenure: input.tenure,
          trainingPlan: null,
        });
    return { agreementId: (agreement as { id: number }).id };
  }

  // ── detach ─────────────────────────────────────────────────────────────────

  async detachFranchise(
    instructorId: number,
    franchiseId: string,
    admin: AdminJwtPayload,
  ): Promise<{ ok: true; voidedAgreementId: number | null }> {
    const ci = await this.getScopedInstructor(instructorId, admin);
    if (franchiseId === ci.franchiseId) {
      throw new CiHandlerDetachError();
    }
    const attached = await this.membershipRepo.isAttached(
      instructorId,
      franchiseId,
    );
    if (!attached) {
      throw new CiNotAttachedError();
    }

    // Void BEFORE removing membership: a mid-crash leaves a voided agreement
    // with the membership still ACTIVE, and a retry skips the void.
    const live =
      await this.agreements.getCurrentLiveCiAgreementForInstructorFranchise(
        instructorId,
        franchiseId,
      );
    if (live) {
      // Secondary agreements carry no training plan, so the receivables
      // VOIDED listener finds no plan and no-ops.
      await this.agreements.voidAgreement(live.id, admin.sub, {
        reason: "franchise-detached",
        unpaidItemsPolicy: "cancel",
      });
    }

    await this.transactions.run(async (t) => {
      await this.membershipRepo.remove(
        { instructorId, franchiseId, removedBy: admin.sub },
        { transaction: t },
      );
      await this.outbox.publish(
        {
          eventName: DomainEvent.COURSE_INSTRUCTOR_FRANCHISE_DETACHED,
          aggregateName: "course-instructor",
          aggregateId: instructorId,
          payload: new CourseInstructorFranchiseLinkEvent(
            instructorId,
            ci.instructorCode,
            ci.name,
            franchiseId,
            null,
            admin.sub,
          ) as unknown as Record<string, unknown>,
          transaction: t,
        },
      );
    });

    return { ok: true, voidedAgreementId: live?.id ?? null };
  }

  // ── hard delete ────────────────────────────────────────────────────────────

  /**
   * Irreversible hard delete of a course instructor (route-gated by
   * SuperAdminGuard; the handler-scope guard still runs for defense in depth).
   *
   * Agreements are permanent financial history behind an ON DELETE RESTRICT
   * FK, so a CI with ANY agreement row (live, voided or expired) is refused —
   * in practice that limits deletion to pending/rejected applications and
   * onboarding mistakes, which is the intent. Membership rows go explicitly
   * (their FK is RESTRICT too); training rows cascade; progression/order rows
   * keep their history with the instructor link nulled by the DB.
   */
  async deleteInstructor(
    instructorId: number,
    admin: AdminJwtPayload,
  ): Promise<{ message: string }> {
    const ci = await this.getScopedInstructor(instructorId, admin);
    const photoPath = ci.photoPath ?? null;

    const agreementCount =
      await this.agreements.countAgreementsTouchingInstructor(instructorId);
    if (agreementCount > 0) {
      throw new CiDeletionBlockedByAgreementsError(agreementCount);
    }

    try {
      await this.transactions.run(async (t) => {
        await this.membershipRepo.deleteAllForInstructor(instructorId, t);
        await this.ciRepo.destroy({ id: instructorId } as any, {
          transaction: t,
        });
      });
    } catch (err) {
      if (isRestrictViolation(err)) {
        throw new CiDeletionReferencedError();
      }
      throw err;
    }

    // Post-commit, best-effort: kick live portal sessions and drop the photo
    // blob. Neither may fail the already-committed delete.
    try {
      await this.sessions.revokeAllFor(sessionPrincipal("ci", instructorId));
    } catch {
      /* best-effort */
    }
    this.photoStorage.deletePhoto(photoPath);
    return { message: "Course instructor deleted" };
  }

  // ── transfer ───────────────────────────────────────────────────────────────

  /**
   * Three idempotent stages, each individually retryable (deliberately not
   * one mega-transaction — issuance and void keep their own txn + outbox
   * semantics). Crash matrix: after 1 → retry reuses the target agreement;
   * after 2 → old agreement voided, pointer still old, retry skips 1–2 and
   * completes 3.
   */
  async transferOwnership(
    instructorId: number,
    input: { franchiseId: string; tenure?: number | null },
    admin: AdminJwtPayload,
  ): Promise<{
    newHandlerAgreementId: number;
    voidedAgreementId: number | null;
  }> {
    const ci = await this.getScopedInstructor(instructorId, admin);
    if (ci.status !== CiStatus.Approved) {
      throw new CiNotApprovedError("transferred");
    }
    if (input.franchiseId === ci.franchiseId) {
      throw new CiAlreadyHandlerError();
    }
    const target = await this.assertAttachableTarget(
      input.franchiseId,
      ci.programId,
    );
    const oldHandlerFranchiseId = ci.franchiseId;

    // Stage 1 — ensure the target is attached and holds a live agreement.
    // issueCiAgreement is idempotent per (CI, franchise): an existing live
    // target agreement is returned as-is (already-attached targets).
    const oldHandlerAgreement =
      await this.agreements.getCurrentLiveCiAgreementForInstructorFranchise(
        instructorId,
        oldHandlerFranchiseId,
      );
    const tenure =
      input.tenure ?? (oldHandlerAgreement as { tenure?: number } | null)?.tenure;
    if (tenure == null) {
      throw new CiTransferTenureRequiredError();
    }
    const alreadyAttached = await this.membershipRepo.isAttached(
      instructorId,
      input.franchiseId,
    );
    if (!alreadyAttached) {
      await this.transactions.run(async (t) => {
        await this.membershipRepo.attach(
          {
            instructorId,
            franchiseId: input.franchiseId,
            attachedBy: admin.sub,
          },
          { transaction: t },
        );
        await this.outbox.publish(
          {
            eventName: DomainEvent.COURSE_INSTRUCTOR_FRANCHISE_ATTACHED,
            aggregateName: "course-instructor",
            aggregateId: instructorId,
            payload: new CourseInstructorFranchiseLinkEvent(
              instructorId,
              ci.instructorCode,
              ci.name,
              input.franchiseId,
              target.franchiseName,
              admin.sub,
            ) as unknown as Record<string, unknown>,
            transaction: t,
          },
        );
      });
    }
    const targetAgreement = (await this.agreements.issueCiAgreement({
      instructorId,
      instructorCode: ci.instructorCode,
      franchiseId: input.franchiseId,
      franchiseeId: target.franchiseeId,
      programId: ci.programId,
      tenure,
      trainingPlan: null,
    })) as { id: number };

    // Stage 2 — void the old handler's agreement WITH CARRY: the receivables
    // listener prepends every unsettled training-fee item onto the target
    // agreement's plan (paid/waived stay settled; qualification untouched).
    // An expired old agreement is not live — nothing to void, nothing carried
    // (accepted v1 edge, see design doc).
    if (oldHandlerAgreement) {
      await this.agreements.voidAgreement(oldHandlerAgreement.id, admin.sub, {
        reason: "ownership-transfer",
        unpaidItemsPolicy: "carry",
        cancelReason: "ownership-transfer",
        successorAgreementId: targetAgreement.id,
      });
    }

    // Stage 3 — flip ownership: old handler fully detached, handler pointer
    // moves. Everything handler-scoped (orders, sessions, region, staff
    // scoping, plan reads, next login's JWT) follows the pointer.
    await this.transactions.run(async (t) => {
      await this.membershipRepo.remove(
        {
          instructorId,
          franchiseId: oldHandlerFranchiseId,
          removedBy: admin.sub,
        },
        { transaction: t },
      );
      await this.ciRepo.update(
        { id: instructorId } as any,
        { franchiseId: input.franchiseId, updatedBy: admin.sub } as any,
        { transaction: t },
      );
      await this.outbox.publish(
        {
          eventName: DomainEvent.COURSE_INSTRUCTOR_OWNERSHIP_TRANSFERRED,
          aggregateName: "course-instructor",
          aggregateId: instructorId,
          payload: new CourseInstructorOwnershipTransferredEvent(
            instructorId,
            ci.instructorCode,
            ci.name,
            oldHandlerFranchiseId,
            input.franchiseId,
            target.franchiseName,
            targetAgreement.id,
            oldHandlerAgreement?.id ?? null,
            admin.sub,
          ) as unknown as Record<string, unknown>,
          transaction: t,
        },
      );
    });

    return {
      newHandlerAgreementId: targetAgreement.id,
      voidedAgreementId: oldHandlerAgreement?.id ?? null,
    };
  }
}
