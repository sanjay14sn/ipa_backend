import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { ProgramRequestRepository } from '../../infrastructure/repositories/program-request.repository';
import { FranchiseRepository } from '../../infrastructure/repositories/franchise.repository';
import { ProgramRequestEntity } from '../../domain/entities/program-request.entity';
import { programRequestToDomain } from '../../infrastructure/mappers/program-request.mapper';
import { AgreementsService } from '../../../contracting/application/services/agreements.service';
import { ReceivableTemplateService } from '../../../receivables/application/services/receivable-template.service';
import { ProgramRequestStatus } from '@shared/enums/domain.enums';
import { ErrorException } from '@shared/errors/error-exception';
import { ListQueryDto, PaginatedResult } from '@shared/pagination/pagination.dto';
import { RequestProgramDto } from '../dto/request-program.dto';
import { ApproveProgramRequestDto } from '../dto/approve-program-request.dto';
import { ProgramRequestEventEmitter } from '../../events/program-request.emitter';
import { ProgramRequestActivatedEvent } from '@shared/events/domain-events.classes';
import { AdminJwtPayload } from '@infra/auth/auth.types';

/**
 * Builds the `sourceDraftId` used to key a program agreement's onboarding
 * receivable template. The franchise onboarding flow keys templates by
 * `franchiseId`; program agreements share the same franchise so they need a
 * distinct scope — `(franchiseId, programId)` uniquely identifies one
 * program agreement per franchise, which is exactly the granularity the
 * receivables aggregate cares about.
 *
 * Kept exported so `ReceivablePlanService.ensurePlanForIssuedAgreement` can
 * derive the same key when looking up the template for a NEW_PROGRAM
 * agreement.
 */
export function programReceivableTemplateKey(
  franchiseId: string,
  programId: number,
): string {
  return `program:${franchiseId}:${programId}`;
}

/**
 * Statuses that block a new request for the same (franchise, program) pair:
 *   - Pending  : awaiting admin decision
 *   - Approved : has a non-terminal agreement attached (active or being signed)
 * After the agreement-status refactor the agreement is the source of truth
 * for activation; the request is a one-shot historical record.
 */
const BLOCKING_REQUEST_STATUSES: ProgramRequestStatus[] = [
  ProgramRequestStatus.Pending,
  ProgramRequestStatus.Approved,
];

export interface ProgramRequestRow {
  id: number;
  franchiseId: string;
  programId: number;
  franchiseeId: number;
  status: string;
  agreementId: number | null;
  requestedAt: Date;
  approvedAt: Date | null;
  activatedAt: Date | null;
  rejectedAt: Date | null;
  rejectionReason: string | null;
  cancelledAt: Date | null;
  franchise?: { id: string; name: string; city?: string; state?: string };
  program?: { id: number; name: string };
  franchisee?: { id: number; name: string; mail?: string; phone?: string };
}

function toRow(row: any): ProgramRequestRow {
  const franchise = row.franchise as any;
  const program = row.program as any;
  const franchisee = row.franchisee as any;
  return {
    id: row.id,
    franchiseId: row.franchiseId,
    programId: row.programId,
    franchiseeId: row.franchiseeId,
    status: row.status,
    agreementId: row.agreementId ?? null,
    requestedAt: row.requestedAt,
    approvedAt: row.approvedAt ?? null,
    activatedAt: row.activatedAt ?? null,
    rejectedAt: row.rejectedAt ?? null,
    rejectionReason: row.rejectionReason ?? null,
    cancelledAt: row.cancelledAt ?? null,
    franchise: franchise
      ? { id: franchise.id, name: franchise.name, city: franchise.city, state: franchise.state }
      : undefined,
    program: program ? { id: program.id, name: program.name } : undefined,
    franchisee: franchisee
      ? {
          id: franchisee.id,
          name: franchisee.name,
          mail: franchisee.email,
          phone: franchisee.phone,
        }
      : undefined,
  };
}

@Injectable()
export class ProgramRequestService {
  constructor(
    private readonly programRequestRepo: ProgramRequestRepository,
    private readonly franchiseRepo: FranchiseRepository,
    @Inject(forwardRef(() => AgreementsService))
    private readonly agreementsService: AgreementsService,
    private readonly receivableTemplates: ReceivableTemplateService,
    private readonly emitter: ProgramRequestEventEmitter,
  ) {}

  private isSuperAdmin(admin: AdminJwtPayload): boolean {
    return admin.adminRole === 'super';
  }

  private async assertAdminCanAccessFranchise(
    franchiseId: string,
    admin: AdminJwtPayload,
  ): Promise<void> {
    if (this.isSuperAdmin(admin)) return;
    const franchise = await this.franchiseRepo.findById(franchiseId);
    if (!franchise || franchise.assignedAdminId !== admin.sub) {
      throw new ErrorException('FORBIDDEN');
    }
  }

  async requestProgram(
    dto: RequestProgramDto,
    franchiseeId: number,
  ): Promise<{ id: number }> {
    const franchise = await this.franchiseRepo.findById(dto.franchiseId);
    if (!franchise || franchise.franchiseeId !== franchiseeId) {
      throw new ErrorException('FORBIDDEN');
    }

    // Block if a program request is already pending/approved for this franchise + program.
    const existing = await this.programRequestRepo.findByFranchiseAndProgram(
      dto.franchiseId,
      dto.programId,
    );
    if (existing && BLOCKING_REQUEST_STATUSES.includes(existing.status)) {
      throw new ErrorException('PROGRAM_REQUEST_EXISTS');
    }

    // Block if a non-void/non-expired agreement already covers this franchise + program
    const hasAgreement = await this.agreementsService.hasActiveAgreementForProgram(
      dto.franchiseId,
      dto.programId,
    );
    if (hasAgreement) {
      throw new ErrorException('PROGRAM_AGREEMENT_EXISTS');
    }

    const entity = ProgramRequestEntity.create({
      franchiseId: dto.franchiseId,
      programId: dto.programId,
      franchiseeId,
      createdBy: franchiseeId,
    });

    const saved = await this.programRequestRepo.save(entity.toProps());
    return { id: saved.id };
  }

  async listForFranchisee(franchiseeId: number): Promise<ProgramRequestRow[]> {
    const rows = await this.programRequestRepo.findByFranchisee(franchiseeId);
    return rows.map(toRow);
  }

  /**
   * For the agreement switcher: program requests that don't yet have an
   * agreement (i.e. `Pending` state). Once approved, the request gets an
   * `agreementId` and the switcher reads the agreement row instead — so this
   * method intentionally filters out anything past `Pending`.
   */
  async listPendingWithoutAgreementForFranchise(
    franchiseId: string,
  ): Promise<ProgramRequestRow[]> {
    const rows = await this.programRequestRepo.findByFranchise(franchiseId);
    return rows
      .filter(
        (row) =>
          row.status === ProgramRequestStatus.Pending && row.agreementId == null,
      )
      .map(toRow);
  }

  async listForAdmin(
    admin: AdminJwtPayload,
    params?: { status?: ProgramRequestStatus; franchiseId?: string },
  ): Promise<ProgramRequestRow[]> {
    if (!this.isSuperAdmin(admin) && params?.franchiseId) {
      await this.assertAdminCanAccessFranchise(params.franchiseId, admin);
    }
    const rows = await this.programRequestRepo.findAllForAdmin(params);
    if (this.isSuperAdmin(admin)) return rows.map(toRow);
    const assignedPage = await this.franchiseRepo.findAllPaginated(
      { page: 1, limit: 10_000 },
      { assignedAdminId: admin.sub },
    );
    const assignedIds = new Set(assignedPage.rows.map((f) => f.id));
    return rows.filter((r) => assignedIds.has(r.franchiseId)).map(toRow);
  }

  async listForAdminPaginated(
    admin: AdminJwtPayload,
    query: ListQueryDto,
  ): Promise<PaginatedResult<ProgramRequestRow>> {
    let allowedFranchiseIds: string[] | undefined;
    if (!this.isSuperAdmin(admin)) {
      if (query.franchiseId) {
        await this.assertAdminCanAccessFranchise(query.franchiseId, admin);
      } else {
        const assignedPage = await this.franchiseRepo.findAllPaginated(
          { page: 1, limit: 10_000 },
          { assignedAdminId: admin.sub },
        );
        allowedFranchiseIds = assignedPage.rows.map((f) => f.id);
      }
    }

    const result = await this.programRequestRepo.findAllForAdminPaginated(
      query,
      allowedFranchiseIds,
    );

    return {
      rows: result.rows.map(toRow),
      total: result.total,
      page: result.page,
      limit: result.limit,
    };
  }

  /**
   * Admin approves a Pending program request. In ONE flow:
   *   1. Validates the request is Pending and admin has access
   *   2. Creates an Agreement (status=Approved, signed=false) with all terms
   *      filled in
   *   3. Transitions ProgramRequest to Approved with `agreementId` linked
   *
   * After this, the agreement is the source of truth — the request row is
   * purely historical. The franchisee can now navigate to
   * `/franchisee/agreement?agreementId=<id>` to sign and pay.
   */
  async approveProgramRequest(
    id: number,
    termsDto: ApproveProgramRequestDto,
    admin: AdminJwtPayload,
  ): Promise<void> {
    const adminId = admin.sub;
    const row = await this.programRequestRepo.findByIdWithIncludes(id);
    if (!row) throw new ErrorException('NOT_FOUND');

    await this.assertAdminCanAccessFranchise(row.franchiseId, admin);

    if (row.status !== ProgramRequestStatus.Pending) {
      throw new ErrorException(
        'INVALID_STATE',
        'Program request must be in Pending status to approve',
      );
    }

    const programName =
      (row.program as any)?.name ?? `Program #${row.programId}`;

    // Backfill totalAmount if the admin client didn't compute one — the
    // amount paid at signing to flip Approved → Valid is the one-time
    // franchise fee. Matches the convention in
    // `agreements.service.ts::setAgreementTerms` (`totalAmount ?? franchiseFee`).
    // Without this, the payment step blocks with "Agreement has no payable
    // amount" because the program-requests admin form posts totalAmount=0.
    const franchiseFee = Number(termsDto.payroll.franchiseFee) || 0;
    const submittedTotal = Number(termsDto.payroll.totalAmount) || 0;
    const effectiveTotal = submittedTotal > 0 ? submittedTotal : franchiseFee;

    // Mirror the franchise approval flow: when the admin opts into
    // installments, set up the receivable template BEFORE the agreement is
    // created. `AgreementsService.createApprovedForProgramRequest` emits
    // `AgreementIssued`, which `ReceivablesAgreementIssuedListener` consumes
    // to materialize the plan. The listener looks up the template by
    // `sourceDraftId`, so it has to exist by the time the event fires.
    //
    // For NEW_FRANCHISE the key is `franchiseId` (one franchise → one
    // onboarding plan). Program agreements share a franchise, so we scope
    // the key with `(franchiseId, programId)`.
    if (termsDto.payroll.installment) {
      if (
        termsDto.payroll.installmentMonths == null ||
        termsDto.payroll.installmentMonths < 1
      ) {
        throw new ErrorException(
          'BAD_REQUEST',
          'installmentMonths is required when installment is true',
        );
      }
      await this.receivableTemplates.upsertOnboardingTemplate({
        sourceDraftId: programReceivableTemplateKey(
          row.franchiseId,
          row.programId,
        ),
        franchiseId: row.franchiseId,
        franchiseeId: row.franchiseeId,
        franchiseFeePrincipal: franchiseFee,
        downPaymentAmount: termsDto.payroll.downPaymentAmount ?? null,
        installmentMonths: termsDto.payroll.installmentMonths,
      });
    } else {
      // Lump-sum approval: nuke any stale template from a prior installment
      // approval attempt for the same (franchise, program), otherwise the
      // listener would happily build a plan we no longer want.
      await this.receivableTemplates.clearOnboardingTemplate(
        programReceivableTemplateKey(row.franchiseId, row.programId),
      );
    }

    // Create the agreement directly as Approved with all terms — no
    // intermediate Draft step. Emits AgreementIssued for downstream
    // listeners (receivables, notifications).
    const agreement = await this.agreementsService.createApprovedForProgramRequest({
      franchiseId: row.franchiseId,
      franchiseeId: row.franchiseeId,
      programId: row.programId,
      title: `Program Agreement – ${programName}`,
      tenure: termsDto.payroll.tenure,
      franchiseFee: termsDto.payroll.franchiseFee,
      monthlyFee: termsDto.payroll.monthlyFee,
      materialCost: termsDto.payroll.materialCost,
      kitCost: termsDto.payroll.kitCost,
      royalty: termsDto.payroll.royalty,
      ciShare: termsDto.payroll.ciShare,
      franchiseShare: termsDto.payroll.franchiseShare,
      gstFranchiseFee: termsDto.payroll.gstFranchiseFee,
      gstRoyalty: termsDto.payroll.gstRoyalty,
      gstMaterialCost: termsDto.payroll.gstMaterialCost,
      installment: termsDto.payroll.installment,
      totalAmount: effectiveTotal,
      createdBy: adminId,
    });

    // Link the new agreement to the request and flip request → Approved.
    const entity = ProgramRequestEntity.reconstitute(
      programRequestToDomain(row),
    );
    const approved = entity.approve(agreement.id, adminId);
    await this.programRequestRepo.save(approved.toProps());
  }

  async rejectProgramRequest(
    id: number,
    reason: string,
    admin: AdminJwtPayload,
  ): Promise<void> {
    const adminId = admin.sub;
    const row = await this.programRequestRepo.findByIdWithIncludes(id);
    if (!row) throw new ErrorException('NOT_FOUND');

    await this.assertAdminCanAccessFranchise(row.franchiseId, admin);

    const entity = ProgramRequestEntity.reconstitute(
      programRequestToDomain(row),
    );
    const rejected = entity.reject(reason, adminId);
    await this.programRequestRepo.save(rejected.toProps());
  }

  async cancelProgramRequest(
    id: number,
    franchiseeId: number,
  ): Promise<void> {
    const row = await this.programRequestRepo.findByIdWithIncludes(id);
    if (!row) throw new ErrorException('NOT_FOUND');

    if (row.franchiseeId !== franchiseeId) {
      throw new ErrorException('FORBIDDEN');
    }

    const entity = ProgramRequestEntity.reconstitute(
      programRequestToDomain(row),
    );
    const cancelled = entity.cancel(franchiseeId);
    await this.programRequestRepo.save(cancelled.toProps());
  }

  /**
   * Legacy hook — pre-refactor this transitioned the request to `Active` on
   * payment verification. After the agreement-status refactor the agreement
   * itself becomes `Valid` (status), and there's no "Active" state on the
   * request anymore. The method is kept as a no-op (with the activation
   * event still firing for downstream listeners) so existing
   * `FranchisePaymentListener` wiring continues to work.
   */
  async markActiveOnPaymentVerified(
    agreementId: number,
    _franchiseeId: number,
  ): Promise<void> {
    const row = await this.programRequestRepo.findByAgreementId(agreementId);
    if (!row) return;
    if (row.status !== ProgramRequestStatus.Approved) return;
    if (row.agreementId == null) return;

    // Emit the activation event for downstream consumers — request status
    // does not change (agreement.status === Valid is the new "activated").
    await this.emitter.emitProgramRequestActivated(
      new ProgramRequestActivatedEvent(
        row.id,
        row.franchiseId,
        row.franchiseeId,
        row.programId,
        row.agreementId,
      ),
    );
  }
}
