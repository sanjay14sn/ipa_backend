import { Injectable, Inject } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import {
  FranchiseRepository,
  type FranchiseIdScope,
} from "../../infrastructure/repositories/franchise.repository";
import { FranchiseEntity } from "../../domain/entities/franchise.entity";
import {
  AgreementStatus,
  AgreementKind,
  FranchiseStatus,
} from "@shared/enums/domain.enums";
import { AgreementsService } from "../../../contracting/application/services/agreements.service";
import { CONTRACTING_READER, type ContractingReader } from "@contracting/index-contracts";
import { ErrorException } from "@shared/errors/error-exception";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import {
  FranchiseApprovedEvent,
  FranchiseActivatedEvent,
  FranchiseRejectedEvent,
  FranchiseeCredentialsIssuedEvent,
  ReceivablesInitialPayableCollectedEvent,
} from "@shared/events/domain-events.classes";
import { FranchiseNetworkEventEmitter } from "../../events/franchise-network.emitter";
import {
  FranchiseDeletionBlockedError,
  FranchiseDeletionReferencedError,
  FranchiseNotFoundError,
} from "../../franchise-network.errors";
import { SetFranchiseTermsDto } from "../dto/set-franchise-terms.dto";
import { UpdateFranchiseDetailsDto } from "../dto/update-franchise-details.dto";
import { FranchiseListQueryDto } from "../dto/franchise-list-query.dto";
import { buildFranchiseExportCsv } from "./franchise-csv.builder";
import { FranchiseeRepository } from "../../../partner-identity/infrastructure/repositories/franchisee.repository";
import { TransactionService } from "@infra/database/transaction.service";
import { SESSION_STORE, SessionStore } from "@infra/auth/session-store";
import { sessionPrincipal } from "@infra/auth/session";
import { ProfilePhotoStorageService } from "@infra/uploads/profile-photo-storage.service";
import { isRestrictViolation } from "@shared/errors/restrict-violation";
import {
  COURSE_INSTRUCTOR_READER,
  type CourseInstructorReader,
} from "@course-instructor/index-contracts";
import { STUDENTS_READER, type StudentsReader } from "@students/index-contracts";
import {
  ORDER_DISPLAY_READER,
  type OrderDisplayReader,
} from "@order-management/index-contracts";
import { ProgramRequestRepository } from "../../infrastructure/repositories/program-request.repository";
import { ProgramReadRepository } from "../../infrastructure/repositories/program-read.repository";
import {
  FranchiseMapper,
  FranchiseePublicDto,
} from "../../infrastructure/mappers/franchise.mapper";
import { EventPublisher } from "@shared/events/event-publisher";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { ReceivablesReadFacade } from "../../../receivables/application/services/receivables-read.facade";
import type { AdminJwtPayload } from "@infra/auth/auth.types";

/** Strip sensitive fields and return a plain object for API responses. */
function toFranchiseePublic(fe: {
  id: number;
  name: string;
  dob: string;
  bloodGroup: string | null;
  communicationAddress: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  phone: string;
  email: string;
  education: string | null;
  occupation: string | null;
  reference: string | null;
  photoPath: string | null;
}): FranchiseePublicDto {
  return {
    id: fe.id,
    name: fe.name,
    dob: fe.dob,
    bloodGroup: fe.bloodGroup ?? null,
    communicationAddress: fe.communicationAddress ?? null,
    city: fe.city ?? null,
    state: fe.state ?? null,
    pincode: fe.pincode ?? null,
    phone: fe.phone,
    email: fe.email,
    education: fe.education ?? null,
    occupation: fe.occupation ?? null,
    reference: fe.reference ?? null,
    photoPath: fe.photoPath ?? null,
  };
}

@Injectable()
export class FranchiseNetworkService {
  constructor(
    private readonly franchiseRepo: FranchiseRepository,
    private readonly agreements: AgreementsService,    @Inject(CONTRACTING_READER)    private readonly contractingReads: ContractingReader,
    private readonly franchiseeRepo: FranchiseeRepository,
    private readonly programReadRepo: ProgramReadRepository,
    private readonly franchiseEmitter: FranchiseNetworkEventEmitter,
    private readonly transactionService: TransactionService,
    private readonly domainEvents: EventPublisher,
    private readonly receivables: ReceivablesReadFacade,
    // Trailing on purpose: spec files construct this service positionally.
    @Inject(STUDENTS_READER)
    private readonly studentReads: StudentsReader,
    @Inject(COURSE_INSTRUCTOR_READER)
    private readonly ciReads: CourseInstructorReader,
    @Inject(ORDER_DISPLAY_READER)
    private readonly orderReads: OrderDisplayReader,
    private readonly programRequests: ProgramRequestRepository,
    @Inject(SESSION_STORE)
    private readonly sessions: SessionStore,
    private readonly photoStorage: ProfilePhotoStorageService,
  ) {}

  findById(id: string) {
    return this.franchiseRepo.findById(id);
  }

  private isSuperAdmin(admin?: AdminJwtPayload): boolean {
    return admin?.adminRole === "super";
  }

  private adminAssignmentWhere(
    admin?: AdminJwtPayload,
  ): Record<string, unknown> {
    if (!admin || this.isSuperAdmin(admin)) return {};
    return { assignedAdminId: admin.sub };
  }

  private assertAdminCanAccessFranchise(
    franchise: { assignedAdminId: number | null; state: string },
    admin: AdminJwtPayload,
  ) {
    if (this.isSuperAdmin(admin)) return;
    if (franchise.assignedAdminId === admin.sub) return;
    throw new ErrorException("FORBIDDEN");
  }

  /**
   * Returns franchise details with all signed agreements grouped by program.
   * Used by the franchisee portal to get their franchise context.
   */
  async franchiseContextForFranchisee(
    franchiseId: string,
    franchiseeId: number,
  ): Promise<Record<string, unknown> | null> {
    const f = await this.franchiseRepo.findById(franchiseId);
    if (!f) return null;
    const plain = FranchiseMapper.toReadDto(f);
    if (Number(plain.franchiseeId) !== franchiseeId) return null;

    const signedAgreements =
      await this.contractingReads.getSignedAgreementsDescForFranchise(
        franchiseId,
      );

    const programIds = [
      ...new Set(
        signedAgreements
          .map((row) => row.programId)
          .filter((id): id is number => id != null),
      ),
    ];
    const programNameById = new Map<number, string>();
    if (programIds.length > 0) {
      const programs = await this.programReadRepo.findByIds(programIds);
      for (const p of programs) programNameById.set(p.id, p.name);
    }

    // `signedAgreements` now mixes Valid + Approved (post-refactor the
    // switcher reads from this list). Prefer Valid when both exist for the
    // same program so a fresh Approved sibling never shadows the active one.
    const byProgramId = new Map<number, (typeof signedAgreements)[number]>();
    for (const row of signedAgreements) {
      const pid = row.programId;
      if (pid == null) continue;
      const current = byProgramId.get(pid);
      if (!current) {
        byProgramId.set(pid, row);
        continue;
      }
      const currentIsValid = current.status === AgreementStatus.Active;
      const rowIsValid = row.status === AgreementStatus.Active;
      if (!currentIsValid && rowIsValid) {
        byProgramId.set(pid, row);
      }
    }
    const activePrograms: Record<string, unknown>[] = [];
    for (const [pid, row] of byProgramId) {
      activePrograms.push({
        ...(row as unknown as Record<string, unknown>),
        programId: pid,
        program: {
          id: pid,
          name: programNameById.get(pid) ?? "Program",
        },
      });
    }

    const operationalStanding =
      await this.receivables.getOperationalStandingForFranchise({
        franchiseId,
        franchiseeId,
      });

    const validAgreementsCount =
      await this.contractingReads.countValidAgreementsForFranchise(franchiseId);

    return {
      ...plain,
      validAgreementsCount,
      isOperational: validAgreementsCount > 0,
      activePrograms,
      operationalStanding,
    };
  }

  /**
   * A franchise is "operational" when it has at least one in-force (Valid)
   * agreement. Derived from agreements — no longer a stored franchise status.
   */
  async isActive(id: string): Promise<boolean> {
    return (await this.contractingReads.countValidAgreementsForFranchise(id)) > 0;
  }

  /**
   * Count of the admin's operational franchises (≥1 Valid agreement) for the
   * admin dashboard. Super admins count across all franchises; regional admins
   * are scoped to the franchises assigned to them.
   */
  async countOperationalFranchises(admin?: AdminJwtPayload): Promise<number> {
    let franchiseIds: string[] | undefined;
    if (admin && !this.isSuperAdmin(admin)) {
      const rows = await this.franchiseRepo.findByAssignedAdmin(admin.sub);
      franchiseIds = rows.map((r) => r.id);
    }
    return this.contractingReads.countOperationalFranchises(franchiseIds);
  }

  /**
   * Latest signed agreement row for a franchise + program combination (for invoice / pricing).
   */
  async getInvoiceTermsForFranchiseProgram(
    franchiseId: string,
    programId: number,
  ) {
    return this.contractingReads.getLatestSignedForFranchiseProgram(
      franchiseId,
      programId,
    );
  }

  async setPayrollTerms(
    franchiseId: string,
    dto: SetFranchiseTermsDto,
    adminId: number,
    adminScope?: AdminJwtPayload,
  ) {
    const f = await this.franchiseRepo.findById(franchiseId);
    if (!f) throw new ErrorException("FRANCHISE_NOT_FOUND");
    if (adminScope) this.assertAdminCanAccessFranchise(f, adminScope);
    FranchiseEntity.reconstitute({
      id: f.id,
      status: f.status,
      franchiseeId: f.franchiseeId ?? null,
      approvedBy: null,
      approvedAt: null,
    }).assertCanSetTerms();
    const draft = await this.agreements.createOrUpdateDraftWithTerms({
      franchiseId,
      franchiseeId: f.franchiseeId,
      programId: dto.programId,
      franchiseFee: dto.franchiseFee,
      monthlyFee: dto.monthlyFee,
      materialCost: dto.materialCost,
      kitCost: dto.kitCost,
      royalty: dto.royalty,
      ciShare: dto.ciShare,
      franchiseShare: dto.franchiseShare,
      gstFranchiseFee: dto.gstFranchiseFee,
      gstRoyalty: dto.gstRoyalty,
      gstMaterialCost: dto.gstMaterialCost,
      installment: dto.installment,
      installmentMonths: dto.installmentMonths ?? null,
      downPayment: dto.downPaymentAmount ?? null,
      tenure: dto.tenure,
      adminId,
    });

    // Templates died with the terms-driven plan flow: the installment inputs
    // above live in the agreement's terms, and the plan derives from them at
    // issuance.
    return draft;
  }

  /**
   * Admin edit of descriptive franchise details. Issued identity
   * (code/stateCode/districtCode/rolls) never regenerates — student and CI
   * code series already reference the franchise rolls — so correcting the
   * state or city deliberately leaves the code as issued.
   */
  async updateFranchiseDetails(
    franchiseId: string,
    dto: UpdateFranchiseDetailsDto,
    admin: AdminJwtPayload,
  ) {
    const f = await this.franchiseRepo.findById(franchiseId);
    if (!f) throw new ErrorException("FRANCHISE_NOT_FOUND");
    this.assertAdminCanAccessFranchise(f, admin);

    const patch: Record<string, unknown> = {};
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (name !== f.name) {
        // Backed by the partial unique index franchise_name_active_unique
        // (WHERE status != 'Rejected'), which catches concurrent claims.
        const clash =
          await this.franchiseRepo.findByNameExcludingRejected(name);
        if (clash && clash.id !== f.id) {
          throw new ErrorException(
            "BAD_REQUEST",
            "A franchise with this name already exists",
          );
        }
      }
      patch.name = name;
    }
    if (dto.type !== undefined) patch.type = dto.type;
    if (dto.address !== undefined) patch.address = dto.address.trim() || null;
    if (dto.city !== undefined) patch.city = dto.city.trim();
    if (dto.state !== undefined) patch.state = dto.state.trim();
    if (dto.pincode !== undefined) patch.pincode = dto.pincode.trim() || null;

    if (Object.keys(patch).length > 0) {
      await this.franchiseRepo.update({ id: franchiseId } as any, patch as any);
    }

    const updated = await this.franchiseRepo.findById(franchiseId);
    return FranchiseMapper.toReadDto(updated!);
  }

  async listApplicationsForAdmin(
    query: ListQueryDto = {},
    admin?: AdminJwtPayload,
  ) {
    const page = await this.franchiseRepo.findApplicationsPaginated(
      query,
      this.adminAssignmentWhere(admin),
    );
    const rows = await this.buildAdminFranchiseListRows(page.rows);
    return { rows, total: page.total, page: page.page, limit: page.limit };
  }

  /**
   * Resolve the program / active-agreement filters into a franchise-id scope
   * via the contracting context (franchise↔program is linked only through
   * agreements). Returns null when no filter applies and "match-none" when
   * the filters provably match nothing (never hand `[]` to Op.in).
   */
  private async resolveAgreementIdScope(
    query: FranchiseListQueryDto,
  ): Promise<FranchiseIdScope | null | "match-none"> {
    const { programId, hasActiveAgreement } = query;
    if (programId == null && hasActiveAgreement == null) return null;

    if (hasActiveAgreement === "no") {
      const activeIds =
        await this.contractingReads.listFranchiseIdsWithAgreements({
          programId,
          activeOnly: true,
        });
      if (programId == null) {
        // Zero active agreements overall — agreement-less franchises included.
        return activeIds.length > 0 ? { excludeIds: activeIds } : null;
      }
      // Some agreement for the program, but no ACTIVE one for it.
      const anyIds =
        await this.contractingReads.listFranchiseIdsWithAgreements({
          programId,
        });
      const active = new Set(activeIds);
      const includeIds = anyIds.filter((id) => !active.has(id));
      return includeIds.length > 0 ? { includeIds } : "match-none";
    }

    // programId alone = any non-CI agreement for the program (any status);
    // with "yes", both conditions land on the same agreement row.
    const includeIds =
      await this.contractingReads.listFranchiseIdsWithAgreements({
        programId,
        activeOnly: hasActiveAgreement === "yes",
      });
    return includeIds.length > 0 ? { includeIds } : "match-none";
  }

  async listAllForAdmin(
    query: FranchiseListQueryDto = {},
    admin?: AdminJwtPayload,
  ) {
    const idScope = await this.resolveAgreementIdScope(query);
    if (idScope === "match-none") {
      return {
        rows: [],
        total: 0,
        page: query.page ?? 1,
        limit: query.limit ?? 20,
      };
    }
    const page = await this.franchiseRepo.findAdminVisiblePaginated(
      query,
      this.adminAssignmentWhere(admin),
      idScope ?? undefined,
    );
    const rows = await this.buildAdminFranchiseListRows(page.rows);
    return { rows, total: page.total, page: page.page, limit: page.limit };
  }

  /**
   * Full filtered result set as CSV — same filters/search/sort and
   * staff-admin scoping as {@link listAllForAdmin}, without pagination
   * (`findPaginated` clamps to MAX_PAGE_LIMIT even for internal callers).
   */
  async exportAllForAdminCsv(
    query: FranchiseListQueryDto = {},
    admin?: AdminJwtPayload,
  ): Promise<string> {
    const idScope = await this.resolveAgreementIdScope(query);
    if (idScope === "match-none") return buildFranchiseExportCsv([]);
    const franchises = await this.franchiseRepo.findAdminVisibleAll(
      query,
      this.adminAssignmentWhere(admin),
      idScope ?? undefined,
    );
    const rows = await this.buildAdminFranchiseListRows(franchises);
    return buildFranchiseExportCsv(rows);
  }

  /**
   * Admin franchise table: one row per franchise (same filters/search as {@link listAllForAdmin}).
   * Owner (`franchisee`) is a sibling for an expandable panel; agreements stay on `franchise`.
   */
  async listFranchiseesWithFranchises(
    query: ListQueryDto = {},
    admin?: AdminJwtPayload,
  ) {
    return this.listAllForAdmin(query, admin);
  }

  /**
   * Loads all agreements for a set of franchise IDs, enriched with program name.
   */
  private async loadAgreementsWithProgramNames(
    franchiseIds: string[],
  ): Promise<Map<string, Record<string, unknown>[]>> {
    const result = new Map<string, Record<string, unknown>[]>();
    if (franchiseIds.length === 0) return result;

    const agreementRows =
      await this.contractingReads.listAgreementsByFranchiseIds(franchiseIds);
    const receivableSummaries =
      await this.receivables.getSummariesForAgreementIds(
        agreementRows.map((agreement) => agreement.id),
      );

    const allProgramIds = [
      ...new Set(
        agreementRows
          .map((a) => a.programId)
          .filter((id): id is number => id != null),
      ),
    ];

    const programNameById = new Map<number, string>();
    if (allProgramIds.length > 0) {
      const programs = await this.programReadRepo.findByIds(allProgramIds);
      for (const p of programs) programNameById.set(p.id, p.name);
    }

    for (const row of agreementRows) {
      const fid = row.franchiseId;
      if (!result.has(fid)) result.set(fid, []);
      result.get(fid)!.push({
        ...(row as unknown as Record<string, unknown>),
        programName:
          row.programId != null
            ? (programNameById.get(row.programId) ?? "Program")
            : null,
        receivables: {
          installmentSummary: receivableSummaries.get(row.id) ?? null,
        },
      });
    }

    return result;
  }

  /** Count of in-force (Valid) agreements in a loaded list, excluding CI agreements. */
  private countValidAgreements(agreements: Record<string, unknown>[]): number {
    return agreements.filter(
      (a) =>
        a.status === AgreementStatus.Active &&
        a.kind !== AgreementKind.CI,
    ).length;
  }

  private async buildAdminFranchiseListRows(
    rows: import("../../infrastructure/persistence/franchise.model").Franchise[],
  ) {
    const franchiseIds = rows.map((f) => f.id);
    const agreementsWithPrograms =
      await this.loadAgreementsWithProgramNames(franchiseIds);

    const franchiseeIds = rows
      .map((f) => f.franchiseeId)
      .filter((id): id is number => id != null);
    const feList =
      franchiseeIds.length > 0
        ? await this.franchiseeRepo.findByIds(franchiseeIds)
        : [];
    const feById = new Map(feList.map((fe) => [fe.id, fe]));

    const out: {
      franchise: Record<string, unknown>;
      franchisee: FranchiseePublicDto | null;
    }[] = [];
    for (const f of rows) {
      const fe =
        f.franchiseeId != null ? feById.get(f.franchiseeId) : undefined;
      const franchiseDto = FranchiseMapper.toReadDto(f);
      const franchiseeDto = fe ? toFranchiseePublic(fe) : null;
      const agreements = agreementsWithPrograms.get(f.id) ?? [];
      const validAgreementsCount = this.countValidAgreements(agreements);
      out.push({
        franchise: {
          ...franchiseDto,
          validAgreementsCount,
          isOperational: validAgreementsCount > 0,
          agreements,
        },
        franchisee: franchiseeDto,
      });
    }
    return out;
  }

  /**
   * Reject a pending application. The franchise row is locked for the
   * transition (entity guard owns the Pending → Rejected rule) and the
   * FRANCHISE_REJECTED notification rides the outbox inside the same
   * transaction, so the status flip and the event are atomic.
   */
  async rejectFranchise(
    franchiseId: string,
    adminId: number,
    reason: string,
    adminScope?: AdminJwtPayload,
  ) {
    await this.transactionService.run(async (t) => {
      const f = await this.franchiseRepo.findByIdForUpdate(franchiseId, t);
      if (!f) throw new ErrorException("FRANCHISE_NOT_FOUND");
      if (adminScope) this.assertAdminCanAccessFranchise(f, adminScope);
      FranchiseEntity.reconstitute({
        id: f.id,
        status: f.status,
        franchiseeId: f.franchiseeId ?? null,
        approvedBy: null,
        approvedAt: null,
      }).assertCanReject();

      const fe = await this.franchiseeRepo.findById(f.franchiseeId, {
        transaction: t,
      });
      if (!fe) throw new ErrorException("FRANCHISEE_NOT_FOUND");

      await this.franchiseRepo.update(
        { id: franchiseId } as any,
        {
          status: FranchiseStatus.Rejected,
          rejectedBy: adminId,
          rejectedAt: new Date(),
          rejectionReason: reason.trim(),
        } as any,
        { transaction: t },
      );

      await this.franchiseEmitter.emitFranchiseRejected(
        new FranchiseRejectedEvent(
          franchiseId,
          fe.id,
          fe.name,
          fe.email,
          reason.trim(),
        ),
        t,
      );
    });

    return this.franchiseRepo.findById(franchiseId);
  }

  /**
   * Irreversible hard delete of a franchise (route-gated by SuperAdminGuard).
   *
   * Refused while anything irreplaceable hangs off the row: students and
   * course instructors (their FKs would CASCADE), issued agreements and
   * membership history (RESTRICT by design — financial/tenure records), or
   * orders. In practice that limits deletion to applications and onboarding
   * mistakes, which is the intent. What does go: unsigned Draft terms,
   * program requests, and — when this was the owner's only franchise — the
   * franchisee login row, so no orphaned portal account survives.
   */
  async deleteFranchise(
    franchiseId: string,
  ): Promise<{ message: string; franchiseeRemoved: boolean }> {
    const f = await this.franchiseRepo.findById(franchiseId);
    if (!f) throw new FranchiseNotFoundError();

    const [studentCount, ciCounts, membershipRows, agreementCount, orderCount] =
      await Promise.all([
        this.studentReads.countStudentsForFranchise(franchiseId),
        this.ciReads.getCounts(franchiseId),
        this.ciReads.countMembershipRowsForFranchise(franchiseId),
        this.agreements.countNonDraftAgreementsForFranchise(franchiseId),
        this.orderReads.countForFranchise(franchiseId),
      ]);

    const plural = (n: number, noun: string) =>
      `${n} ${noun}${n === 1 ? "" : "s"}`;
    const blockers: string[] = [];
    if (studentCount > 0) blockers.push(plural(studentCount, "student"));
    if (ciCounts.ciTotal > 0) {
      blockers.push(plural(ciCounts.ciTotal, "course instructor"));
    } else if (membershipRows > 0) {
      blockers.push(
        plural(membershipRows, "course-instructor attachment record"),
      );
    }
    if (agreementCount > 0) {
      blockers.push(plural(agreementCount, "issued agreement"));
    }
    if (orderCount > 0) blockers.push(plural(orderCount, "order"));
    if (blockers.length > 0) {
      throw new FranchiseDeletionBlockedError(blockers);
    }

    const franchiseeId = f.franchiseeId ?? null;
    let franchiseeRemoved = false;
    let franchiseePhotoPath: string | null = null;
    try {
      await this.transactionService.run(async (t) => {
        await this.agreements.deleteDraftAgreementsForFranchise(franchiseId, t);
        await this.programRequests.deleteAllForFranchise(franchiseId, t);
        await this.franchiseRepo.destroy({ id: franchiseId } as any, {
          transaction: t,
        });
        if (franchiseeId == null) return;
        // The owner's login goes with their last franchise — an orphaned
        // franchisee row would still be able to sign in. With zero franchises
        // left they can hold no agreements/orders (those all carry a
        // franchiseId), so this destroy cannot trip a RESTRICT.
        const remaining = await this.franchiseRepo.findAllForFranchisee(
          franchiseeId,
        );
        const others = remaining.filter((row) => row.id !== franchiseId);
        if (others.length === 0) {
          const fe = await this.franchiseeRepo.findById(franchiseeId, {
            transaction: t,
          });
          franchiseePhotoPath = fe?.photoPath ?? null;
          await this.franchiseeRepo.destroy({ id: franchiseeId } as any, {
            transaction: t,
          });
          franchiseeRemoved = true;
        }
      });
    } catch (err) {
      if (isRestrictViolation(err)) {
        throw new FranchiseDeletionReferencedError();
      }
      throw err;
    }

    // Post-commit, best-effort: kick the removed owner's sessions and drop
    // their photo blob. Neither may fail the already-committed delete.
    if (franchiseeRemoved && franchiseeId != null) {
      try {
        await this.sessions.revokeAllFor(
          sessionPrincipal("franchisee", franchiseeId),
        );
      } catch {
        /* best-effort */
      }
      this.photoStorage.deletePhoto(franchiseePhotoPath);
    }
    return { message: "Franchise deleted", franchiseeRemoved };
  }

  async getApplicationDetailForAdmin(
    franchiseId: string,
    admin?: AdminJwtPayload,
  ) {
    const f = await this.franchiseRepo.findById(franchiseId);
    if (!f) throw new ErrorException("FRANCHISE_NOT_FOUND");
    if (admin) this.assertAdminCanAccessFranchise(f, admin);

    const franchisee = f.franchiseeId
      ? await this.franchiseeRepo.findById(f.franchiseeId)
      : null;
    const franchiseeDto = franchisee ? toFranchiseePublic(franchisee) : null;

    const agreementsWithPrograms = await this.loadAgreementsWithProgramNames([
      franchiseId,
    ]);
    const agreements = agreementsWithPrograms.get(franchiseId) ?? [];
    const validAgreementsCount = this.countValidAgreements(agreements);

    return {
      franchise: {
        ...FranchiseMapper.toReadDto(f),
        validAgreementsCount,
        isOperational: validAgreementsCount > 0,
      },
      franchisee: franchiseeDto,
      agreements,
    };
  }

  async approveFranchise(
    franchiseId: string,
    adminId: number,
    password: string,
    programId?: number,
    adminScope?: AdminJwtPayload,
  ) {
    const f = await this.transactionService.run(async (t) => {
      const row = await this.franchiseRepo.findByIdForUpdate(franchiseId, t);
      if (!row) throw new ErrorException("FRANCHISE_NOT_FOUND");
      FranchiseEntity.reconstitute({
        id: row.id,
        status: row.status,
        franchiseeId: row.franchiseeId ?? null,
        approvedBy: null,
        approvedAt: null,
      }).assertCanApprove();
      return row;
    });
    if (adminScope) this.assertAdminCanAccessFranchise(f, adminScope);

    let resolvedProgramId = programId ?? undefined;
    if (resolvedProgramId == null) {
      const draft =
        await this.contractingReads.findLatestDraftPropsForFranchise(
          franchiseId,
        );
      resolvedProgramId = draft?.programId ?? undefined;
    }

    if (resolvedProgramId == null) {
      throw new ErrorException(
        "INVALID_STATE",
        "programId is required to approve franchise (pass in body or ensure a draft agreement exists)",
      );
    }

    const draftRow =
      await this.contractingReads.findLatestDraftPropsForFranchiseProgram(
        franchiseId,
        resolvedProgramId,
      );

    if (
      !draftRow ||
      draftRow.id == null ||
      draftRow.franchiseFee == null ||
      Number(draftRow.franchiseFee) <= 0
    ) {
      throw new ErrorException(
        "INVALID_STATE",
        "Admin must set agreement terms before approving",
      );
    }

    const tenure = draftRow.tenure ?? 12;
    if (f.franchiseeId == null) {
      throw new ErrorException(
        "INVALID_STATE",
        "Franchise must have a franchisee to approve",
      );
    }

    await this.franchiseRepo.update(
      { id: franchiseId } as any,
      {
        status: FranchiseStatus.Approved,
        approvedBy: adminId,
        approvedAt: new Date(),
      } as any,
    );

    const franchisee = await this.franchiseeRepo.findById(f.franchiseeId);
    if (!franchisee) {
      throw new ErrorException(
        "INVALID_STATE",
        "Franchisee record not found for franchise",
      );
    }

    // Portal credentials are the admin-typed password from the approval
    // dialog — issued synchronously here (the old AGREEMENT_DRAFT_READY
    // auto-generation listener is gone). On a re-application by an
    // already-credentialed franchisee this deliberately rotates to the
    // password the admin just typed.
    const passwordHash = await bcrypt.hash(password, 10);
    await this.franchiseeRepo.update(
      { id: franchisee.id } as any,
      {
        password: passwordHash,
        credentialsIssuedAt: new Date(),
        mustChangePassword: false,
      } as any,
    );

    await this.franchiseEmitter.emitFranchiseApproved(
      new FranchiseApprovedEvent(
        franchiseId,
        resolvedProgramId,
        tenure,
        f.franchiseeId,
        adminId,
        f.name ?? "",
        franchisee.email ?? "",
        franchisee.name ?? "",
        draftRow.id ?? null,
      ),
    );

    // Credential email rides the bare event pipeline — the plaintext must
    // never persist in an outbox row.
    await this.domainEvents.publish(
      DomainEvent.FRANCHISEE_CREDENTIALS_ISSUED,
      new FranchiseeCredentialsIssuedEvent(
        franchiseId,
        franchisee.id,
        franchisee.name ?? "",
        franchisee.email ?? "",
        password,
      ),
    );

    return this.franchiseRepo.findById(franchiseId);
  }

  /**
   * Emit the one-time FRANCHISE_ACTIVATED notification. "Activation" is now
   * derived — there is no franchise status to flip. We notify only when this is
   * the franchise's FIRST valid agreement (count just went 0 → 1). This method
   * is only invoked for NEW_FRANCHISE agreements once they are `Valid`, so the
   * first valid agreement is the main one. The count guard also prevents
   * re-notifying once the franchise has other valid (program/renewal)
   * agreements. (Payment verification is expected to be deduped upstream, so a
   * duplicate initial-payment event is not a practical re-notify source.)
   */
  async activateFranchise(franchiseId: string) {
    const validCount =
      await this.contractingReads.countValidAgreementsForFranchise(franchiseId);
    if (validCount !== 1) return this.franchiseRepo.findById(franchiseId);

    const updated = await this.franchiseRepo.findById(franchiseId);
    if (!updated?.franchiseeId) return updated ?? null;

    const franchisee = await this.franchiseeRepo.findById(updated.franchiseeId);
    if (!franchisee) return updated;

    await this.domainEvents.publish(
      DomainEvent.FRANCHISE_ACTIVATED,
      new FranchiseActivatedEvent(
        franchiseId,
        franchisee.id,
        franchisee.name ?? "",
        franchisee.email ?? "",
        updated.name ?? "",
      ),
    );

    return updated;
  }

  async activateFromInitialPayableCollection(
    event: ReceivablesInitialPayableCollectedEvent,
  ) {
    const agreement = await this.contractingReads.getAgreementForPayment(
      event.agreementId,
      event.franchiseeId,
    );
    if (!agreement) return;
    if (agreement.franchiseId !== event.franchiseId) return;
    // Post-refactor "Signed" is now `Valid`. We also accept a still-Approved
    // agreement that has `signed=true`, since the activation listener may
    // race with the linkPayment transition.
    if (
      agreement.status !== AgreementStatus.Active &&
      !(agreement.status === AgreementStatus.Approved && agreement.signed)
    )
      return;
    if (agreement.kind !== AgreementKind.FRANCHISE) return;
    await this.activateFranchise(event.franchiseId);
  }

  listByFranchisee(franchiseeId: number, query: ListQueryDto = {}) {
    return this.franchiseRepo.findByFranchiseeIdPaginated(franchiseeId, query);
  }
}
