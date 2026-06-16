import { Injectable, Inject, forwardRef } from "@nestjs/common";
import { FranchiseRepository } from "../../infrastructure/repositories/franchise.repository";
import { FranchiseEntity } from "../../domain/entities/franchise.entity";
import {
  AgreementStatus,
  AgreementType,
  FranchiseStatus,
} from "@shared/enums/domain.enums";
import {
  generateFranchiseId,
  normalizeFranchiseGeo,
} from "@shared/ids/franchise-geo-ids";
import { AgreementsService } from "../../../contracting/application/services/agreements.service";
import { ContractingReadFacade } from "../../../contracting/application/services/contracting-read.facade";
import type { AgreementProps } from "../../../contracting/domain/entities/agreement.entity";
import { ErrorException } from "@shared/errors/error-exception";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import {
  FranchiseApprovedEvent,
  FranchiseActivatedEvent,
  ReceivablesInitialPayableCollectedEvent,
} from "@shared/events/domain-events.classes";
import { FranchiseNetworkEventEmitter } from "../../events/franchise-network.emitter";
import { ApplyForFranchiseDto } from "../dto/apply-for-franchise.dto";
import { SetFranchiseTermsDto } from "../dto/set-franchise-terms.dto";
import { FranchiseeRepository } from "../../../partner-identity/infrastructure/repositories/franchisee.repository";
import { TransactionService } from "@infra/database/transaction.service";
import { ProgramReadRepository } from "../../infrastructure/repositories/program-read.repository";
import {
  FranchiseMapper,
  FranchiseePublicDto,
} from "../../infrastructure/mappers/franchise.mapper";
import { EventPublisher } from "@shared/events/event-publisher";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { ReceivableTemplateService } from "../../../receivables/application/services/receivable-template.service";
import { ReceivablesReadFacade } from "../../../receivables/application/services/receivables-read.facade";
import { AdminRepository } from "../../../platform-admin/infrastructure/repositories/admin.repository";
import type { AdminJwtPayload } from "@infra/auth/auth.types";

/** Strip sensitive fields and return a plain object for API responses. */
function toFranchiseePublic(fe: {
  id: number;
  name: string;
  dob: string;
  bloodGroup: string | null;
  communicationAddress: string | null;
  phone: string;
  email: string;
  education: string | null;
  occupation: string | null;
  reference: string | null;
}): FranchiseePublicDto {
  return {
    id: fe.id,
    name: fe.name,
    dob: fe.dob,
    bloodGroup: fe.bloodGroup ?? null,
    communicationAddress: fe.communicationAddress ?? null,
    phone: fe.phone,
    email: fe.email,
    education: fe.education ?? null,
    occupation: fe.occupation ?? null,
    reference: fe.reference ?? null,
  };
}

@Injectable()
export class FranchiseNetworkService {
  constructor(
    private readonly franchiseRepo: FranchiseRepository,
    @Inject(forwardRef(() => AgreementsService))
    private readonly agreements: AgreementsService,
    @Inject(forwardRef(() => ContractingReadFacade))
    private readonly contractingReads: ContractingReadFacade,
    private readonly franchiseeRepo: FranchiseeRepository,
    private readonly programReadRepo: ProgramReadRepository,
    private readonly franchiseEmitter: FranchiseNetworkEventEmitter,
    private readonly transactionService: TransactionService,
    private readonly domainEvents: EventPublisher,
    private readonly receivableTemplates: ReceivableTemplateService,
    @Inject(forwardRef(() => ReceivablesReadFacade))
    private readonly receivables: ReceivablesReadFacade,
    private readonly adminRepo: AdminRepository,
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

  private async resolveAssignedAdminId(state: string): Promise<number | null> {
    const regionalAdmin = await this.adminRepo.findActiveStaffByState(state);
    if (regionalAdmin) return regionalAdmin.id;
    const superAdmin = await this.adminRepo.findActiveSuperAdmin();
    return superAdmin?.id ?? null;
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
      const currentIsValid = current.status === AgreementStatus.Valid;
      const rowIsValid = row.status === AgreementStatus.Valid;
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
          name: programNameById.get(pid) ?? `Program #${pid}`,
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
  ): Promise<AgreementProps | null> {
    return this.contractingReads.getLatestSignedForFranchiseProgram(
      franchiseId,
      programId,
    );
  }

  /**
   * Authenticated franchisee applies for an additional franchise (already has an account).
   * Creates a pending franchise and one Draft agreement for the requested program.
   */
  async applyForFranchise(dto: ApplyForFranchiseDto, franchiseeId: number) {
    const id = generateFranchiseId(
      normalizeFranchiseGeo({
        type: dto.type,
        state: dto.state,
        pincode: dto.pincode,
      }),
    );
    const assignedAdminId = await this.resolveAssignedAdminId(dto.state);
    return this.transactionService.run(async (t) => {
      try {
        await this.franchiseRepo.create(
          {
            id,
            name: dto.name,
            type: dto.type,
            status: FranchiseStatus.Pending,
            address: dto.address ?? null,
            city: dto.city,
            state: dto.state,
            pincode: dto.pincode ?? null,
            franchiseeId,
            assignedAdminId,
            assignedAt: assignedAdminId ? new Date() : null,
            assignedByAdminId: null,
          } as any,
          { transaction: t },
        );
      } catch (e: any) {
        if (e?.name === "SequelizeUniqueConstraintError") {
          throw new ErrorException(
            "BAD_REQUEST",
            "Franchise name must be unique",
          );
        }
        throw e;
      }

      await this.agreements.createDraftAgreementApplication(
        {
          franchiseId: id,
          franchiseeId,
          programId: dto.programId,
          title: `Franchise Agreement ${id}`,
        },
        t,
      );

      return this.franchiseRepo.findById(id, { transaction: t });
    });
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
      tenure: dto.tenure,
      adminId,
    });

    if (dto.installment) {
      await this.receivableTemplates.upsertOnboardingTemplate({
        sourceDraftId: franchiseId,
        franchiseId,
        franchiseeId: f.franchiseeId,
        franchiseFeePrincipal: dto.franchiseFee,
        downPaymentAmount: dto.downPaymentAmount ?? null,
        installmentMonths: dto.installmentMonths!,
      });
    } else {
      await this.receivableTemplates.clearOnboardingTemplate(franchiseId);
    }

    return draft;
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

  async listAllForAdmin(query: ListQueryDto = {}, admin?: AdminJwtPayload) {
    const page = await this.franchiseRepo.findAdminVisiblePaginated(
      query,
      this.adminAssignmentWhere(admin),
    );
    const rows = await this.buildAdminFranchiseListRows(page.rows);
    return { rows, total: page.total, page: page.page, limit: page.limit };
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
            ? (programNameById.get(row.programId) ??
              `Program #${row.programId}`)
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
        a.status === AgreementStatus.Valid &&
        a.type !== AgreementType.CI_AGREEMENT,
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

  async rejectFranchise(
    franchiseId: string,
    adminId: number,
    reason?: string,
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
    }).assertCanReject();
    await this.franchiseRepo.update(
      { id: franchiseId } as any,
      {
        status: FranchiseStatus.Rejected,
        rejectedBy: adminId,
        rejectedAt: new Date(),
        rejectionReason: reason?.trim() || null,
      } as any,
    );
    return this.franchiseRepo.findById(franchiseId);
  }

  /**
   * Suspend a franchise (admin). Suspension now lives on the agreement, not the
   * franchise row: we suspend the franchise's main (NEW_FRANCHISE) agreement,
   * whose `Valid → Suspended` transition is what drops the franchise out of
   * operational standing. The franchise row owns no operational status anymore.
   */
  async suspendFranchise(
    franchiseId: string,
    adminId: number,
    adminScope?: AdminJwtPayload,
  ) {
    const f = await this.franchiseRepo.findById(franchiseId);
    if (!f) throw new ErrorException("FRANCHISE_NOT_FOUND");
    if (adminScope) this.assertAdminCanAccessFranchise(f, adminScope);
    const main =
      await this.contractingReads.getMainAgreementForFranchise(franchiseId);
    if (!main) {
      throw new ErrorException(
        "INVALID_STATE",
        "Franchise has no agreement to suspend",
      );
    }
    await this.agreements.suspendAgreement(main.id, adminId, null, adminScope);
    return this.franchiseRepo.findById(franchiseId);
  }

  async assignFranchiseToAdmin(
    franchiseId: string,
    targetAdminId: number,
    assignedByAdminId: number,
  ) {
    const f = await this.franchiseRepo.findById(franchiseId);
    if (!f) throw new ErrorException("FRANCHISE_NOT_FOUND");

    const target = await this.adminRepo.findById(targetAdminId);
    if (!target || !target.isActive) {
      throw new ErrorException("BAD_REQUEST", "Target admin is not active");
    }

    if (target.role !== "super") {
      const adminState = target.state?.trim().toLowerCase();
      const franchiseState = f.state.trim().toLowerCase();
      if (!adminState || adminState !== franchiseState) {
        throw new ErrorException(
          "BAD_REQUEST",
          "Admin state must match franchise state",
        );
      }
    }

    await this.franchiseRepo.update(
      { id: franchiseId } as any,
      {
        assignedAdminId: targetAdminId,
        assignedAt: new Date(),
        assignedByAdminId,
      } as any,
    );
    return this.franchiseRepo.findById(franchiseId);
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

  async getTermsForFranchisee(franchiseId: string, franchiseeId: number) {
    const f = await this.franchiseRepo.findById(franchiseId);
    if (!f) throw new ErrorException("FRANCHISE_NOT_FOUND");
    if (f.franchiseeId !== franchiseeId) {
      throw new ErrorException("FORBIDDEN");
    }

    const pendingAgreements =
      await this.contractingReads.listPendingAgreementsForFranchisee(
        franchiseId,
        franchiseeId,
      );

    if (!pendingAgreements.length) {
      throw new ErrorException(
        "NOT_FOUND",
        "No pending agreements for this franchise",
      );
    }

    const programIds = [
      ...new Set(
        pendingAgreements
          .map((a) => a.programId)
          .filter((id): id is number => id != null),
      ),
    ];
    const programNameById = new Map<number, string>();
    if (programIds.length > 0) {
      const programs = await this.programReadRepo.findByIds(programIds);
      for (const p of programs) programNameById.set(p.id, p.name);
    }

    return pendingAgreements.map((row) => ({
      ...(row as unknown as Record<string, unknown>),
      programName:
        row.programId != null
          ? (programNameById.get(row.programId) ?? null)
          : null,
    }));
  }

  async approveFranchise(
    franchiseId: string,
    adminId: number,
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

    if (draftRow.installment === true) {
      await this.receivables.assertReadyForApproval({
        sourceDraftId: franchiseId,
        franchiseeId: f.franchiseeId,
        franchiseFeePrincipal: Number(draftRow.franchiseFee ?? 0),
      });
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
      agreement.status !== AgreementStatus.Valid &&
      !(agreement.status === AgreementStatus.Approved && agreement.signed)
    )
      return;
    if (agreement.type !== AgreementType.NEW_FRANCHISE) return;
    await this.activateFranchise(event.franchiseId);
  }

  listByFranchisee(franchiseeId: number, query: ListQueryDto = {}) {
    return this.franchiseRepo.findByFranchiseeIdPaginated(franchiseeId, query);
  }
}
