import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { ProgramRequestRepository } from '../../infrastructure/repositories/program-request.repository';
import { FranchiseRepository } from '../../infrastructure/repositories/franchise.repository';
import { ProgramRequestEntity } from '../../domain/entities/program-request.entity';
import { programRequestToDomain } from '../../infrastructure/mappers/program-request.mapper';
import { AgreementsService } from '../../../contracting/application/services/agreements.service';
import { AgreementType, ProgramRequestStatus } from '@shared/enums/domain.enums';
import { ErrorException } from '@shared/errors/error-exception';
import { ListQueryDto, PaginatedResult } from '@shared/pagination/pagination.dto';
import { RequestProgramDto } from '../dto/request-program.dto';
import { ApproveProgramRequestDto } from '../dto/approve-program-request.dto';
import { ProgramRequestEventEmitter } from '../../events/program-request.emitter';
import { ProgramRequestActivatedEvent } from '@shared/events/domain-events.classes';
import { AdminJwtPayload } from '@infra/auth/auth.types';

const ACTIVE_STATUSES: ProgramRequestStatus[] = [
  ProgramRequestStatus.Requested,
  ProgramRequestStatus.TermsSet,
  ProgramRequestStatus.PendingSignature,
  ProgramRequestStatus.Active,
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

    const existing = await this.programRequestRepo.findByFranchiseAndProgram(
      dto.franchiseId,
      dto.programId,
    );
    if (existing && ACTIVE_STATUSES.includes(existing.status)) {
      throw new ErrorException(
        'CONFLICT',
        'An active or pending request already exists for this program',
      );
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

  async approveProgramRequest(
    id: number,
    termsDto: ApproveProgramRequestDto,
    admin: AdminJwtPayload,
  ): Promise<void> {
    const adminId = admin.sub;
    const row = await this.programRequestRepo.findByIdWithIncludes(id);
    if (!row) throw new ErrorException('NOT_FOUND');

    await this.assertAdminCanAccessFranchise(row.franchiseId, admin);

    if (row.status !== ProgramRequestStatus.Requested) {
      throw new ErrorException('INVALID_STATE', 'Program request must be in Requested status to approve');
    }

    const programName =
      (row.program as any)?.name ?? `Program #${row.programId}`;

    const draft = await this.agreementsService.createDraft({
      type: AgreementType.NEW_PROGRAM,
      franchiseId: row.franchiseId,
      franchiseeId: row.franchiseeId,
      programId: row.programId,
      title: `Program Agreement – ${programName}`,
      createdBy: adminId,
    });

    await this.agreementsService.adminSetTermsOnDraftAgreement(
      draft.id,
      adminId,
      {
        programId: row.programId,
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
        tenure: termsDto.payroll.tenure,
        totalAmount: termsDto.payroll.totalAmount,
      },
    );

    await this.agreementsService.sendForSignature(draft.id, adminId);

    const entity = ProgramRequestEntity.reconstitute(
      programRequestToDomain(row),
    );
    const withAgreement = entity.approveWithAgreement(draft.id, adminId);
    const pendingSignature = withAgreement.sendForSignature(adminId);

    await this.programRequestRepo.save(pendingSignature.toProps());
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

  async markSigned(agreementId: number, franchiseeId: number): Promise<void> {
    const row = await this.programRequestRepo.findByAgreementId(agreementId);
    if (!row) return;

    const entity = ProgramRequestEntity.reconstitute(programRequestToDomain(row));
    if (entity.isActive()) return;
    const activated = entity.markSigned(franchiseeId);
    const saved = await this.programRequestRepo.save(activated.toProps());

    await this.emitter.emitProgramRequestActivated(
      new ProgramRequestActivatedEvent(
        saved.id,
        saved.franchiseId,
        saved.franchiseeId,
        saved.programId,
        saved.agreementId!,
      ),
    );
  }
}
