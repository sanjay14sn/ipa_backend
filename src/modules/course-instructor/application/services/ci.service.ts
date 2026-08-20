import { Injectable, Inject } from "@nestjs/common";
import { Op } from "@sequelize/core";
import type { Transaction } from "@sequelize/core";
import * as bcrypt from "bcrypt";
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
import { buildCourseInstructorExportCsv } from "./ci-csv.builder";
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

  findById(id: number) {
    return this.ciRepo.findById(id);
  }

  /**
   * Admin back-fill provisioning port: create an EXISTING (already-operating)
   * course instructor directly in the Approved review state inside the
   * caller's transaction, with portal credentials issued on the spot.
   * Course-instructor owns the insert (roll allocation + instructor code) and
   * the credentials columns; the admin-chosen plaintext password is echoed
   * back so the ORCHESTRATOR can emit the credentials email post-commit
   * (plaintext must never persist in an outbox row). Operational standing
   * (valid/expired/void) stays derived from the back-signed CI agreement the
   * caller creates.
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
      password: string;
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

    // Issue credentials (admin-chosen password, bcrypt-hashed on the CI row).
    const plainPassword = input.password;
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
    password: string,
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
    const email = ci.email.trim().toLowerCase();
    const next = CourseInstructorMapper.toDomain(ci).approve(adminId);
    // Credentials are the admin-typed password from the approval dialog,
    // issued in the same write as the status transition (the old
    // COURSE_INSTRUCTOR_APPROVED auto-generation listener is gone).
    const passwordHash = await bcrypt.hash(password, 10);
    await this.ciRepo.update(
      { id } as any,
      {
        ...next.toStatusPatch(),
        email,
        password: passwordHash,
        credentialsIssuedAt: new Date(),
        isActive: true,
      } as any,
    );
    const approved = await this.ciRepo.findById(id);
    if (!approved) return null;

    // Credential email rides the bare event pipeline — the plaintext must
    // never persist in an outbox row.
    await this.events.publish(
      DomainEvent.COURSE_INSTRUCTOR_CREDENTIALS_ISSUED,
      new CourseInstructorCredentialsIssuedEvent(
        approved.id,
        approved.instructorCode,
        email,
        password,
      ),
    );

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
   * sets the admin-typed password and re-emails it. Available in every
   * environment — the old NODE_ENV gate left production CIs stranded.
   */
  async adminResendCredentialsEmail(
    id: number,
    plainPassword: string,
    admin: AdminJwtPayload,
  ) {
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
   * Full filtered export of the admin CI table as CSV — same filters/search
   * and staff-admin scoping as {@link listAllForAdmin} (incl. the "valid"
   * operational sentinel and the membership-widened franchise filter),
   * without pagination.
   */
  async exportAllForAdminCsv(
    query: ListQueryDto = {},
    admin?: AdminJwtPayload,
  ): Promise<string> {
    const scope = await this.resolveAdminListScope(query, admin);
    if (!scope) return buildCourseInstructorExportCsv([]);
    const rows = await this.ciRepo.listAllForAdminExport(
      scope.listQuery,
      scope.staticWhere,
      scope.extraWhere,
    );
    const instructorIds = rows.map((ci) => ci.id);
    const [operationalById, completedById, programs] = await Promise.all([
      this.contracting.getCiOperationalStatusMap(instructorIds),
      this.ciTrainingReads.getCompletedThroughLevelMap(instructorIds),
      this.catalog.findProgramsByIds([
        ...new Set(rows.map((ci) => ci.programId)),
      ]),
    ]);
    const programNameById = new Map(
      (programs as Array<{ id: number; name?: string | null }>).map((p) => [
        p.id,
        p.name ?? "",
      ]),
    );
    return buildCourseInstructorExportCsv(
      rows.map((ci) => {
        const json = (ci as any).toJSON() as Record<string, unknown>;
        const completed = completedById.get(ci.id);
        return {
          row: json,
          franchiseName: String(
            (json.franchise as { name?: string } | null)?.name ?? "",
          ),
          programName: programNameById.get(ci.programId) ?? "",
          operationalStatus: operationalById.get(ci.id) ?? "void",
          eligibilityLevel: completed ? completed.code || completed.name : "New",
        };
      }),
    );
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

  /**
   * Shared scope resolution for the admin list AND the CSV export: staff
   * visibility (handler-based), the attached-or-handler franchise filter,
   * the program filter, and the `status: "valid"` operational sentinel
   * (NOT a stored review status — resolved to the id set whose latest CI
   * agreement is Valid). Returns null when the scope can only match nothing.
   */
  private async resolveAdminListScope(
    query: ListQueryDto,
    admin?: AdminJwtPayload,
  ): Promise<{
    listQuery: ListQueryDto;
    staticWhere: Record<string, unknown>;
    extraWhere: Record<string, unknown>;
  } | null> {
    const operationalFilter = query.status === "valid";
    const extraWhere: Record<string, unknown> = {};
    if (!operationalFilter && query.status != null && query.status !== "") {
      extraWhere.status = query.status;
    }
    const staticWhere: Record<string, unknown> = {};
    const visibleFranchises =
      await this.franchiseReads.listVisibleFranchiseIdsForAdmin(admin);
    if (visibleFranchises) {
      if (!visibleFranchises.length) return null;
      staticWhere.franchiseId = { [Op.in]: visibleFranchises };
    }
    if (query.programId != null) staticWhere.programId = query.programId;
    const fid = query.franchiseId?.trim();
    // The franchise filter matches ATTACHED-or-handler (membership), while the
    // staff-visibility scoping above stays handler-based: a staff admin still
    // only sees CIs whose handler franchise is theirs, filtered down to the
    // ones attached to `fid`.
    let idFilter: number[] | null = null;
    if (fid) {
      if (visibleFranchises && !visibleFranchises.includes(fid)) {
        return null;
      }
      idFilter =
        await this.membershipRepo.listActiveInstructorIdsByFranchise(fid);
      if (!idFilter.length) return null;
    }
    if (operationalFilter) {
      const validIds = await this.contracting.getValidCourseInstructorIds(
        visibleFranchises ?? undefined,
      );
      if (!validIds.length) return null;
      idFilter = idFilter
        ? idFilter.filter((id) => validIds.includes(id))
        : validIds;
      if (!idFilter.length) return null;
    }
    if (idFilter) staticWhere.id = { [Op.in]: idFilter };

    // Don't let the "valid" sentinel leak into the column filter / search.
    const listQuery = operationalFilter
      ? { ...query, status: undefined }
      : query;
    return { listQuery, staticWhere, extraWhere };
  }

  private async listAllForAdminScoped(
    query: ListQueryDto = {},
    admin?: AdminJwtPayload,
  ) {
    const emptyPage = {
      rows: [] as unknown[],
      total: 0,
      page: query.page ?? 1,
      limit: query.limit ?? 20,
    };
    const scope = await this.resolveAdminListScope(query, admin);
    if (!scope) return emptyPage;
    const result = await this.ciRepo.listAllForAdmin(
      scope.listQuery,
      scope.staticWhere,
      scope.extraWhere,
    );
    const instructorIds = result.rows.map((ci) => ci.id);
    const [operationalById, completedById] = await Promise.all([
      this.contracting.getCiOperationalStatusMap(instructorIds),
      this.ciTrainingReads.getCompletedThroughLevelMap(instructorIds),
    ]);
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
          // Eligibility: highest completed training level; null = brand-new CI.
          completedThroughLevel: completedById.get(ci.id) ?? null,
        };
      }),
    };
  }
}
