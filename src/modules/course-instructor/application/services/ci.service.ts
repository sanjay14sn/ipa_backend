import { Injectable, Inject } from "@nestjs/common";
import { Op } from "@sequelize/core";
import type { Transaction } from "@sequelize/core";
import * as bcrypt from "bcrypt";
import { randomBytes } from "crypto";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { CiStatus } from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { EventPublisher } from "@shared/events/event-publisher";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  CiTrainingPlanRowInput,
  CourseInstructorApprovedEvent,
  CourseInstructorCredentialsIssuedEvent,
} from "@shared/events/domain-events.classes";
import { CourseInstructorRepository } from "../../infrastructure/repositories/course-instructor.repository";
import { CourseInstructorFranchiseRepository } from "../../infrastructure/repositories/course-instructor-franchise.repository";
import { CourseInstructorMapper } from "../../infrastructure/mappers/course-instructor.mapper";
import { CourseInstructorEntity } from "../../domain/entities/course-instructor.entity";
import { FRANCHISE_READER, type FranchiseReader } from "@franchise-network/index-contracts";
import { CONTRACTING_READER, type ContractingReader } from "@contracting/index-contracts";
import { CiAgreementViewService } from "@contracting/application/services/ci-agreement-view.service";
import { CITrainingService } from "@ci-training/application/services/ci-training.service";
import { CITrainingReadFacade } from "@ci-training/application/services/ci-training-read.facade";
import { buildCiCode } from "@shared/ids/entity-codes";
import { resolveStateCode } from "@shared/ids/state-district-codes";
import { CounterRepository } from "@shared/ids/counter.repository";
import { TransactionService } from "@infra/database/transaction.service";
import { AcademicCatalogReadFacade } from "@academic-catalog/application/services/academic-catalog-read.facade";

@Injectable()
export class CIService {
  constructor(
    private readonly ciRepo: CourseInstructorRepository,
    @Inject(FRANCHISE_READER)
    private readonly franchiseReads: FranchiseReader,
    private readonly events: EventPublisher,    @Inject(CONTRACTING_READER)    private readonly contracting: ContractingReader,
    private readonly ciAgreements: CiAgreementViewService,
    private readonly ciTrainingReads: CITrainingReadFacade,
    private readonly catalog: AcademicCatalogReadFacade,
    private readonly counters: CounterRepository,
    private readonly transactions: TransactionService,
    private readonly outbox: OutboxPublisherService,
    private readonly membershipRepo: CourseInstructorFranchiseRepository,
  ) {}

  private issueTempPassword(): string {
    return randomBytes(8).toString("hex");
  }

  findById(id: number) {
    return this.ciRepo.findById(id);
  }

  /**
   * Admin back-fill provisioning port: create an EXISTING (already-operating)
   * course instructor directly in the Approved review state inside the
   * caller's transaction, with portal credentials issued on the spot.
   * Course-instructor owns the insert (roll allocation + instructor code) and
   * the credentials columns; the plaintext temp password is returned so the
   * ORCHESTRATOR can emit the credentials email post-commit (plaintext must
   * never persist in an outbox row). Operational standing (valid/expired/
   * void) stays derived from the back-signed CI agreement the caller creates.
   */
  async createApprovedExisting(
    input: {
      franchiseId: string;
      programId: number;
      programCode: string;
      stateCode: string;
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
      createdBy: number;
    },
    opts: { transaction: Transaction },
  ): Promise<{ id: number; instructorCode: string; plainPassword: string }> {
    const t = opts.transaction;

    const rollSeq = await this.counters.allocate(
      "ci:program-state",
      `${input.programCode}/${input.stateCode}`,
      t,
    );
    const instructorCode = buildCiCode({
      programCode: input.programCode,
      stateCode: input.stateCode,
      rollNo: rollSeq,
    });

    const created = await this.ciRepo.create(
      {
        instructorCode,
        franchiseId: input.franchiseId,
        programId: input.programId,
        programCode: input.programCode,
        stateCode: input.stateCode,
        rollSeq,
        name: input.name,
        dob: input.dob,
        phone: input.phone,
        email: input.email,
        address: input.address,
        city: input.city,
        bloodGroup: input.bloodGroup,
        education: input.education,
        occupation: input.occupation,
        reference: input.reference,
        // Onboarding workflow state only; operational standing is derived
        // from the back-signed CI agreement created by the caller.
        status: CiStatus.Approved,
        createdBy: input.createdBy,
      } as any,
      { transaction: t },
    );
    const instructorId = (created as any).id as number;

    // Membership row from birth — see createApplication.
    await this.membershipRepo.attach(
      {
        instructorId,
        franchiseId: input.franchiseId,
        attachedBy: input.createdBy,
      },
      { transaction: t },
    );

    // Issue credentials (temp password, bcrypt-hashed, stored on the CI row).
    const plainPassword = this.issueTempPassword();
    const password = await bcrypt.hash(plainPassword, 10);
    await this.ciRepo.update(
      { id: instructorId } as any,
      {
        password,
        credentialsIssuedAt: new Date(),
        isActive: true,
        updatedBy: input.createdBy,
      } as any,
      { transaction: t },
    );

    return { id: instructorId, instructorCode, plainPassword };
  }

  async getForFranchise(id: number, franchiseId: string) {
    const ci = await this.ciRepo.findById(id);
    if (!ci)
      throw new ErrorException("NOT_FOUND", "Course instructor not found");
    // Handler or any actively-attached franchise may read the CI (the handler
    // equality short-circuits the membership lookup on the common path).
    if (
      ci.franchiseId !== franchiseId &&
      !(await this.membershipRepo.isAttached(id, franchiseId))
    ) {
      throw new ErrorException("FORBIDDEN");
    }
    return ci;
  }

  async getOnboardingStatusForFranchise(id: number, franchiseId: string) {
    const ci = await this.getForFranchise(id, franchiseId);
    const [agreement, validNow, training, operationalStatus] =
      await Promise.all([
        this.contracting.getCurrentCiAgreementForInstructor(ci.id),
        this.contracting.isCourseInstructorCurrentlyValid(ci.id),
        this.ciTrainingReads.getInstructorOnboardingTrainingState(ci.id),
        this.contracting.getCiOperationalStatus(ci.id),
      ]);

    return {
      courseInstructor: ci,
      approvalStatus: ci.status,
      // Derived operational standing (valid/expired/void) from the latest CI
      // agreement — distinct from the review `approvalStatus` above.
      operationalStatus,
      credentialsIssued: !!ci.credentialsIssuedAt,
      agreement: agreement ?? null,
      validNow,
      training,
    };
  }

  async getForAdmin(id: number, _admin: AdminJwtPayload) {
    const ci = await this.ciRepo.findById(id);
    if (!ci)
      throw new ErrorException("NOT_FOUND", "Course instructor not found");
    await this.assertAdminScope(ci.franchiseId, _admin);
    return ci;
  }

  async getAgreementForAdmin(id: number, admin: AdminJwtPayload) {
    const ci = await this.getForAdmin(id, admin);
    return this.ciAgreements.getForInstructor(ci.id);
  }

  private async assertAdminScope(franchiseId: string, admin?: AdminJwtPayload) {
    if (!admin || admin.adminRole === "super") return;
    const franchise = await this.franchiseReads.findById(franchiseId);
    if (!franchise || franchise.assignedAdminId !== admin.sub) {
      throw new ErrorException("FORBIDDEN");
    }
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
    const franchise = await this.franchiseReads.findById(input.franchiseId);
    if (!franchise) {
      throw new ErrorException("NOT_FOUND", "Franchise not found");
    }

    // Resolve program code
    const program = await this.catalog.findProgramById(input.programId);
    if (!program.code?.trim()) {
      throw new ErrorException('BAD_REQUEST', `Program ${input.programId} has no code — set Program.code first`);
    }
    const programCode = program.code.trim();

    // Resolve state code (prefer already-stored stateCode from franchise, fall back to resolving from state name)
    const franchiseStateCode = (franchise as any).stateCode as string | null;
    const stateCode = franchiseStateCode ?? resolveStateCode((franchise as any).state as string);

    // Reject a duplicate email up-front with a clear, fixable message instead
    // of letting the unique constraint surface as an opaque 500 to the client.
    const email = input.email?.trim();
    if (email) {
      const existingCi = await this.ciRepo.findByEmail(email);
      if (existingCi) {
        throw new ErrorException("DUPLICATE_VALUE", {
          message: "An account with this email already exists",
          details: {
            fields: { email: "An account with this email already exists" },
          },
        });
      }
    }

    // Allocate roll number inside a transaction
    return this.transactions.run(async (t) => {
      const rollSeq = await this.counters.allocate('ci:program-state', `${programCode}/${stateCode}`, t);
      const instructorCode = buildCiCode({ programCode, stateCode, rollNo: rollSeq });

      const created = await this.ciRepo.create({
        instructorCode,
        franchiseId: input.franchiseId,
        programId: input.programId,
        programCode,
        stateCode,
        rollSeq,
        name: input.name,
        dob: input.dob,
        phone: input.phone,
        email: input.email,
        address: input.address,
        city: input.city,
        bloodGroup: input.bloodGroup,
        education: input.education,
        occupation: input.occupation,
        reference: input.reference,
        status: CiStatus.Pending,
        createdBy: input.franchiseeId,
      } as any, { transaction: t });
      // Membership row from birth (any review status) — the franchisee CI list
      // joins course_instructor_franchises, so a Pending application without a
      // row would vanish from it.
      await this.membershipRepo.attach(
        {
          instructorId: (created as any).id as number,
          franchiseId: input.franchiseId,
          attachedBy: input.franchiseeId,
        },
        { transaction: t },
      );
      return created;
    });
  }

  /**
   * Eager-uniqueness probe for the CI creation forms (admin + franchisee).
   * Trim-only normalization mirrors the write path. Advisory only — the
   * write path re-checks before insert.
   */
  async checkEmailAvailability(
    email: string,
    excludeId?: number,
  ): Promise<{ available: boolean }> {
    const existing = await this.ciRepo.findByEmail(email.trim());
    return {
      available: !existing || (excludeId != null && existing.id === excludeId),
    };
  }

  async adminApprove(
    id: number,
    adminId: number,
    tenure: number,
    admin?: AdminJwtPayload,
    trainingPlan?: CiTrainingPlanRowInput[] | null,
  ) {
    const ci = await this.ciRepo.findById(id);
    if (!ci)
      throw new ErrorException("NOT_FOUND", "Course instructor not found");
    await this.assertAdminScope(ci.franchiseId, admin);
    // Approval issues portal credentials by email; without an address the
    // mail listener would silently skip and strand the CI (audit F30). The
    // listener's `if (!to) return;` stays as defense-in-depth.
    if (!ci.email?.trim()) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Course instructor has no email address — add one before approving",
      );
    }
    const next = CourseInstructorMapper.toDomain(ci).approve(adminId);
    await this.ciRepo.update(
      { id } as any,
      { ...next.toStatusPatch() } as any,
    );
    const approved = await this.ciRepo.findById(id);
    if (!approved) return null;

    // Idempotent ensure-attach: rows exist from application time; this only
    // repairs CIs that predate the membership backfill running.
    await this.membershipRepo.attach({
      instructorId: approved.id,
      franchiseId: approved.franchiseId,
      attachedBy: adminId,
    });

    const franchise = await this.franchiseReads.findById(approved.franchiseId);
    if (franchise?.franchiseeId != null) {
      await this.outbox.publish({
        eventName: DomainEvent.COURSE_INSTRUCTOR_APPROVED,
        aggregateName: "course-instructor",
        aggregateId: approved.id,
        payload: new CourseInstructorApprovedEvent(
          approved.id,
          approved.instructorCode,
          approved.name,
          approved.email ?? null,
          approved.franchiseId,
          franchise.franchiseeId,
          approved.programId,
          tenure,
          trainingPlan ?? null,
        ) as unknown as Record<string, unknown>,
      });
    }

    return approved;
  }

  async adminReject(id: number, adminId: number, admin?: AdminJwtPayload) {
    const ci = await this.ciRepo.findById(id);
    if (!ci)
      throw new ErrorException("NOT_FOUND", "Course instructor not found");
    await this.assertAdminScope(ci.franchiseId, admin);
    const next = CourseInstructorMapper.toDomain(ci).reject(adminId);
    await this.ciRepo.update({ id } as any, next.toStatusPatch() as any);
    return this.ciRepo.findById(id);
  }

  /**
   * Manual recovery valve for a lost/failed CI credential email (audit F30):
   * regenerates the temp password and re-emails it. Available in every
   * environment — the old NODE_ENV gate left production CIs stranded.
   */
  async adminResendCredentialsEmail(id: number, admin: AdminJwtPayload) {
    const ci = await this.ciRepo.findById(id);
    if (!ci)
      throw new ErrorException("NOT_FOUND", "Course instructor not found");
    await this.assertAdminScope(ci.franchiseId, admin);

    CourseInstructorEntity.reconstitute({
      id: ci.id,
      status: ci.status,
      updatedBy: null,
    }).assertCanReceiveCredentials();

    const email = ci.email?.trim().toLowerCase();
    if (!email) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Course instructor email is missing",
      );
    }

    const plainPassword = this.issueTempPassword();
    const password = await bcrypt.hash(plainPassword, 10);

    await this.ciRepo.update(
      { id: ci.id } as any,
      {
        email,
        password,
        credentialsIssuedAt: new Date(),
        isActive: true,
        updatedBy: admin.sub,
      } as any,
    );

    await this.events.publish(
      DomainEvent.COURSE_INSTRUCTOR_CREDENTIALS_ISSUED,
      new CourseInstructorCredentialsIssuedEvent(
        ci.id,
        ci.instructorCode,
        email,
        plainPassword,
      ),
    );

    return { ok: true };
  }

  async listForFranchise(
    franchiseId: string,
    query: ListQueryDto = {},
    scope: { programId?: number; agreementId?: number } = {},
  ) {
    const programId =
      (await this.contracting.resolveProgramScopeForFranchise(franchiseId, {
        programId: scope.programId,
        agreementId: scope.agreementId,
      })) ?? undefined;
    const result = await this.ciRepo.listForFranchise(
      franchiseId,
      query,
      programId,
    );
    const instructorIds = result.rows.map((ci) => (ci as any).id as number);
    const operationalById =
      await this.contracting.getCiOperationalStatusMap(instructorIds);
    const rows = result.rows.map((ci) => {
      const activeTraining = (ci as any).trainings?.[0] as any;
      const json = (ci as any).toJSON();
      delete json.trainings;
      // Auth credential — never ship it on a list row.
      delete json.password;
      return {
        ...json,
        // Derived operational standing (valid/expired/void) from the latest CI
        // agreement — replaces the removed CiStatus.Active/Inactive column.
        operationalStatus: operationalById.get((ci as any).id) ?? "void",
        // Whether the CALLING franchise is this CI's handler (owner). The list
        // is membership-joined, so attached-but-not-handled CIs appear with
        // isHandler: false — visible + certificate-eligible, but not orderable
        // or session-assignable by this franchise.
        isHandler: json.franchiseId === franchiseId,
        // No active, incomplete training => nothing to order => report as
        // "ordered" so the franchisee dialog ( !materialsOrdered ) excludes
        // graduated / between-level CIs (mirrors how completed students drop out
        // of the material request via their terminal status).
        materialsOrdered: activeTraining ? activeTraining.materialsOrdered : true,
      };
    });
    return { ...result, rows };
  }

  listAllForAdmin(query: ListQueryDto = {}, _admin?: AdminJwtPayload) {
    return this.listAllForAdminScoped(query, _admin);
  }

  listSummariesForAdmin(query: ListQueryDto = {}) {
    return this.ciRepo.listCISummariesForAdmin(query);
  }

  /**
   * Count of operational course instructors (latest CI agreement is Valid) for
   * the admin dashboard. `franchiseIds` undefined → all; empty → none; else
   * scoped to those franchises.
   */
  countOperationalForFranchises(franchiseIds?: string[]): Promise<number> {
    return this.contracting.countOperationalCourseInstructors(franchiseIds);
  }

  /**
   * HANDLER-based count for the admin dashboard's per-franchise CI buckets.
   * Deliberately NOT membership-based: a shared CI must count once, under its
   * owner, or the per-franchise loop double-counts it.
   */
  countForHandlerFranchise(
    franchiseId: string,
    status?: CiStatus,
  ): Promise<number> {
    return this.ciRepo.countForFranchise(franchiseId, status);
  }

  private async listAllForAdminScoped(
    query: ListQueryDto = {},
    admin?: AdminJwtPayload,
  ) {
    // `status: "valid"` is NOT a stored review status — it's the derived
    // operational filter ("active" CIs). Resolve it to the set of instructor
    // ids whose latest CI agreement is Valid and filter by id; otherwise treat
    // `status` as a literal review-status column filter.
    const operationalFilter = query.status === "valid";
    const extraWhere: Record<string, unknown> = {};
    if (!operationalFilter && query.status != null && query.status !== "") {
      extraWhere.status = query.status;
    }
    const staticWhere: Record<string, unknown> = {};
    const visibleFranchises =
      await this.franchiseReads.listVisibleFranchiseIdsForAdmin(admin);
    const emptyPage = {
      rows: [] as unknown[],
      total: 0,
      page: query.page ?? 1,
      limit: query.limit ?? 20,
    };
    if (visibleFranchises) {
      if (!visibleFranchises.length) {
        return emptyPage;
      }
      staticWhere.franchiseId = { [Op.in]: visibleFranchises };
    }
    const fid = query.franchiseId?.trim();
    // The franchise filter matches ATTACHED-or-handler (membership), while the
    // staff-visibility scoping above stays handler-based: a staff admin still
    // only sees CIs whose handler franchise is theirs, filtered down to the
    // ones attached to `fid`.
    let idFilter: number[] | null = null;
    if (fid) {
      if (visibleFranchises && !visibleFranchises.includes(fid)) {
        return emptyPage;
      }
      idFilter =
        await this.membershipRepo.listActiveInstructorIdsByFranchise(fid);
      if (!idFilter.length) return emptyPage;
    }
    if (operationalFilter) {
      const validIds = await this.contracting.getValidCourseInstructorIds(
        visibleFranchises ?? undefined,
      );
      if (!validIds.length) return emptyPage;
      idFilter = idFilter
        ? idFilter.filter((id) => validIds.includes(id))
        : validIds;
      if (!idFilter.length) return emptyPage;
    }
    if (idFilter) staticWhere.id = { [Op.in]: idFilter };

    // Don't let the "valid" sentinel leak into the column filter / search.
    const listQuery = operationalFilter
      ? { ...query, status: undefined }
      : query;
    const result = await this.ciRepo.listAllForAdmin(
      listQuery,
      staticWhere,
      extraWhere,
    );
    const instructorIds = result.rows.map((ci) => ci.id);
    const operationalById =
      await this.contracting.getCiOperationalStatusMap(instructorIds);
    return {
      ...result,
      rows: result.rows.map((ci) => {
        const json = (ci as any).toJSON();
        // Auth credential — never ship it on a list row.
        delete json.password;
        return {
          ...json,
          // Derived operational standing (valid/expired/void) from the CI agreement.
          operationalStatus: operationalById.get(ci.id) ?? "void",
        };
      }),
    };
  }
}
