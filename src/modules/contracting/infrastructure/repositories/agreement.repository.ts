import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { Agreement } from "../persistence/agreement.model";
import { AgreementMapper } from "../mappers/agreement.mapper";
import {
  AgreementEntity,
  AgreementProps,
} from "../../domain/entities/agreement.entity";
import { IAgreementRepository } from "../../domain/interfaces/agreement.repository.interface";
import { ErrorException } from "@shared/errors/error-exception";
import { AgreementStatus, AgreementType } from "@shared/enums/domain.enums";

/** Lean projection used for the switcher feed — avoids domain-entity reconstitution. */
export type SwitcherAgreementRow = {
  agreementId: number;
  franchiseId: string;
  franchiseeId: number;
  type: AgreementType;
  status: AgreementStatus;
  /** True once the franchisee has signed (independent of status). */
  signed: boolean;
  programId: number | null;
  programName: string | null;
  programCode: string | null;
  title: string;
  tenure: number | null;
  expiresAt: Date | null;
  franchiseeSignedAt: Date | null;
  createdAt: Date | null;
  /** True when `agreement.paymentId` is non-null. Post-refactor, agreement
   *  status `Valid` already implies payment is linked — kept for read-side
   *  compatibility with consumers that key off the boolean directly. */
  paymentLinked: boolean;
};
import { PaginationService } from "@shared/pagination/pagination.service";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { Franchise } from '@franchise-network/infrastructure/persistence/franchise.model';
import { Franchisee } from '@partner-identity/infrastructure/persistence/franchisee.model';

@Injectable()
export class AgreementRepository
  extends BaseRepository<Agreement, number>
  implements IAgreementRepository
{
  constructor(
    @Inject("SEQUELIZE") s: Sequelize,
    private readonly pagination: PaginationService,
  ) {
    super(Agreement, s);
  }

  private assertProgramId(row: Agreement, context: string): void {
    if (row.programId == null) {
      throw new ErrorException(
        "NOT_FOUND",
        `Agreement ${context} missing programId`,
      );
    }
  }

  private rowToProps(row: Agreement): AgreementProps {
    return AgreementMapper.toDomain(row as Agreement).toProps();
  }

  /**
   * Race-safe one-time claim of the free franchise kit dispatch: only
   * succeeds while `franchiseKitOrderId` is still NULL. Returns true when
   * this caller won the claim. The same conditional write also flips the
   * readable `materialsDispatched` tag (+ timestamp) so it can never drift
   * from the dispatch order.
   */
  async claimFranchiseKitDispatch(
    agreementId: number,
    orderId: number,
    t?: Transaction,
  ): Promise<boolean> {
    const [affected] = await this.update(
      { id: agreementId, franchiseKitOrderId: null } as any,
      {
        franchiseKitOrderId: orderId,
        materialsDispatched: true,
        materialsDispatchedAt: new Date(),
      } as any,
      t ? ({ transaction: t } as any) : undefined,
    );
    return affected > 0;
  }

  /**
   * Records the path of the PDF persisted at signing time. Dedicated write
   * (not part of `save()`/`toPersistence`) so the async AGREEMENT_SIGNED
   * listener cannot race concurrent entity saves — see the note in
   * `AgreementMapper.toDomain`.
   */
  async updateSignedPdfPath(id: number, signedPdfPath: string): Promise<void> {
    await this.update({ id } as any, { signedPdfPath } as any);
  }

  async findEntityById(id: number): Promise<AgreementEntity | null> {
    const row = await (this.model as typeof Agreement).findByPk(id);
    if (!row) return null;
    this.assertProgramId(row as Agreement, String(id));
    return AgreementMapper.toDomain(row as Agreement);
  }

  async findEntityByIdForFranchisee(
    id: number,
    franchiseeId: number,
  ): Promise<AgreementEntity | null> {
    const row = await (this.model as typeof Agreement).findOne({
      where: { id, franchiseeId } as any,
    } as any);
    if (!row) return null;
    this.assertProgramId(row as Agreement, String(id));
    return AgreementMapper.toDomain(row as Agreement);
  }

  async findAllForAdmin(franchiseId?: string): Promise<AgreementEntity[]> {
    const where: Record<string, unknown> = {};
    if (franchiseId != null && franchiseId !== "") {
      where.franchiseId = franchiseId;
    }
    const rows = await (this.model as typeof Agreement).findAll({
      where: where as any,
      order: [["createdAt", "DESC"]],
    } as any);
    return this.mapRowsToEntities(rows as Agreement[]);
  }

  async mapRowsToEntities(rows: Agreement[]): Promise<AgreementEntity[]> {
    return rows.map((row) => {
      this.assertProgramId(row as Agreement, String(row.id));
      return AgreementMapper.toDomain(row as Agreement);
    });
  }

  async findAllForFranchisee(
    franchiseeId: number,
    franchiseId?: string,
  ): Promise<AgreementEntity[]> {
    const where: Record<string, unknown> = { franchiseeId };
    if (franchiseId != null) where.franchiseId = franchiseId;
    const rows = await (this.model as typeof Agreement).findAll({
      where: where as any,
      order: [["createdAt", "DESC"]],
    } as any);
    return this.mapRowsToEntities(rows as Agreement[]);
  }

  async findLatestSignedAgreementForFranchise(
    franchiseId: string,
  ): Promise<AgreementEntity | null> {
    const row = await (this.model as typeof Agreement).findOne({
      where: {
        franchiseId,
        status: AgreementStatus.Valid,
        type: { [Op.in]: [AgreementType.NEW_FRANCHISE, AgreementType.RENEWAL] },
      } as any,
      order: [["id", "DESC"]],
    } as any);
    if (!row) return null;
    this.assertProgramId(row as Agreement, String(row.id));
    return AgreementMapper.toDomain(row as Agreement);
  }

  /**
   * Returns the latest NEW_FRANCHISE or RENEWAL agreement for a franchise,
   * regardless of status — used by the operational-access guard to determine
   * whether the franchisee can use the portal. Post-refactor the agreement IS
   * the lifecycle: `Approved` means "issued, not yet activated"; `Valid` means
   * in-force. The receivable plan tracks installment progress but no longer
   * gates portal access.
   *
   * RENEWAL must be in the set: once the original NEW_FRANCHISE agreement
   * expires and a renewal is issued, the newer RENEWAL row (ORDER BY id DESC)
   * is the one that reflects the franchise's standing — looking only at the
   * Expired NEW_FRANCHISE row would lock out a validly renewed franchisee.
   */
  async findMainAgreementForFranchise(
    franchiseId: string,
  ): Promise<AgreementProps | null> {
    const row = await (this.model as typeof Agreement).findOne({
      where: {
        franchiseId,
        type: { [Op.in]: [AgreementType.NEW_FRANCHISE, AgreementType.RENEWAL] },
      } as any,
      order: [["id", "DESC"]],
    } as any);
    if (!row) return null;
    return this.rowToProps(row as Agreement);
  }

  /**
   * Count the franchise's in-force agreements — `Valid` status, excluding
   * CI agreements (those belong to the instructor, not the franchise). This
   * is the derived "operational" signal that replaces the old
   * `franchise.status === Active` snapshot.
   */
  async countValidForFranchise(franchiseId: string): Promise<number> {
    return (this.model as typeof Agreement).count({
      where: {
        franchiseId,
        status: AgreementStatus.Valid,
        type: { [Op.ne]: AgreementType.CI_AGREEMENT },
      } as any,
    });
  }

  /**
   * Number of DISTINCT franchises that are operational (have at least one
   * Valid, non-CI agreement). `franchiseIds === undefined` counts across all
   * franchises (super admin); an empty array counts none (scoped admin with no
   * franchises); a non-empty array scopes to those franchises.
   */
  async countDistinctFranchisesWithValidAgreement(
    franchiseIds?: string[],
  ): Promise<number> {
    if (franchiseIds && franchiseIds.length === 0) return 0;
    const where: Record<string, unknown> = {
      status: AgreementStatus.Valid,
      type: { [Op.ne]: AgreementType.CI_AGREEMENT },
    };
    if (franchiseIds) where.franchiseId = { [Op.in]: franchiseIds };
    return (this.model as typeof Agreement).count({
      where: where as any,
      distinct: true,
      col: "franchiseId",
    });
  }

  async save(
    entity: AgreementEntity,
    options?: { transaction?: Transaction },
  ): Promise<AgreementEntity> {
    const p = entity.toProps();
    if (!p.id) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Cannot save agreement without id",
      );
    }
    await this.update(
      { id: p.id } as any,
      AgreementMapper.toPersistence(entity) as any,
      options?.transaction ? { transaction: options.transaction } : undefined,
    );
    const reloaded = await this.findEntityByIdInTransaction(
      p.id,
      options?.transaction,
    );
    if (!reloaded) {
      throw new ErrorException("NOT_FOUND", "Agreement missing after save");
    }
    return reloaded;
  }

  private async findEntityByIdInTransaction(
    id: number,
    transaction?: Transaction,
  ): Promise<AgreementEntity | null> {
    const row = await (this.model as typeof Agreement).findByPk(
      id,
      transaction ? ({ transaction } as any) : undefined,
    );
    if (!row) return null;
    this.assertProgramId(row as Agreement, String(id));
    return AgreementMapper.toDomain(row as Agreement);
  }

  async createWithProgram(entity: AgreementEntity): Promise<AgreementEntity> {
    const p = entity.toProps();
    if (p.id !== 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        "createWithProgram expects a new entity (id 0)",
      );
    }
    const row = await this.create({
      type: p.type,
      status: p.status,
      franchiseId: p.franchiseId,
      franchiseeId: p.franchiseeId,
      courseInstructorId: p.courseInstructorId,
      programId: p.programId,
      title: p.title,
      notes: p.notes,
      metadata: p.metadata,
      tenure: p.tenure,
      expiresAt: p.expiresAt,
      franchiseFee: p.franchiseFee,
      monthlyFee: p.monthlyFee,
      materialCost: p.materialCost,
      kitCost: p.kitCost,
      royalty: p.royalty,
      ciShare: p.ciShare,
      franchiseShare: p.franchiseShare,
      gstFranchiseFee: p.gstFranchiseFee,
      gstRoyalty: p.gstRoyalty,
      gstMaterialCost: p.gstMaterialCost,
      installment: p.installment,
      paymentId: p.paymentId,
      franchiseeSignedAt: p.franchiseeSignedAt,
      dateOfSigning: p.dateOfSigning,
      createdBy: p.createdBy,
      updatedBy: p.updatedBy,
    } as any);
    return AgreementMapper.toDomain(row as Agreement);
  }

  /** @deprecated Dead code — no active callers. Kept for compilation; remove in a follow-up. */
  async createCiAgreement(input: {
    franchiseId: string;
    franchiseeId: number;
    programId: number;
    instructorId: number;
    title: string;
  }): Promise<AgreementProps> {
    const row = await Agreement.create({
      type: AgreementType.CI_AGREEMENT,
      status: AgreementStatus.Approved,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      programId: input.programId,
      courseInstructorId: input.instructorId,
      title: input.title,
    } as any);
    return this.rowToProps(row as Agreement);
  }

  async findPaginatedForFranchisee(
    franchiseeId: number,
    query: ListQueryDto,
    franchiseId?: string,
  ): Promise<{
    rows: (AgreementProps & { franchise: { id: string; name: string } | null; franchisee: { id: number; name: string } | null })[];
    total: number;
    page: number;
    limit: number;
  }> {
    const staticWhere: Record<string, unknown> = { franchiseeId };
    if (franchiseId != null && franchiseId !== "") {
      staticWhere.franchiseId = franchiseId;
    }
    const extraWhere: Record<string, unknown> = {};
    if (query.status != null && query.status !== "") {
      extraWhere.status = query.status;
    }
    if (query.type != null && query.type !== "") {
      extraWhere.type = query.type;
    }
    const page = await this.pagination.paginateWithQuery<Agreement>(
      Agreement,
      query,
      {
        staticWhere,
        extraWhere,
        searchFields: ["title"],
        defaultSortField: "createdAt",
        include: [
          { model: Franchise, attributes: ['id', 'name'], required: false },
          { model: Franchisee, attributes: ['id', 'name'], required: false },
        ] as any,
      },
    );
    const rows = (page.rows as Agreement[]).map((r) => {
      const fr = (r as any).franchise as { id?: string; name?: string } | null;
      const fe = (r as any).franchisee as { id?: number; name?: string } | null;
      return {
        ...this.rowToProps(r),
        franchise: fr ? { id: fr.id ?? r.franchiseId, name: fr.name?.trim() ?? '' } : null,
        franchisee: fe ? { id: fe.id ?? r.franchiseeId, name: fe.name?.trim() ?? '' } : null,
      };
    });
    return {
      rows,
      total: page.total,
      page: page.page,
      limit: page.limit,
    };
  }

  async findPaginatedForAdmin(
    query: ListQueryDto,
    franchiseIds?: string[],
  ): Promise<{
    rows: (AgreementProps & { franchise: { id: string; name: string } | null; franchisee: { id: number; name: string } | null })[];
    total: number;
    page: number;
    limit: number;
  }> {
    const staticWhere: Record<string, unknown> = {};
    if (franchiseIds) {
      if (franchiseIds.length === 0) {
        return {
          rows: [],
          total: 0,
          page: query.page ?? 1,
          limit: query.limit ?? 20,
        };
      }
      staticWhere.franchiseId = { [Op.in]: franchiseIds };
    }
    const franchiseId = query.franchiseId;
    if (franchiseId != null && franchiseId !== "") {
      if (franchiseIds && !franchiseIds.includes(franchiseId)) {
        return {
          rows: [],
          total: 0,
          page: query.page ?? 1,
          limit: query.limit ?? 20,
        };
      }
      staticWhere.franchiseId = franchiseId;
    }
    const extraWhere: Record<string, unknown> = {};
    if (query.status != null && query.status !== "") {
      extraWhere.status = query.status;
    }
    if (query.type != null && query.type !== "") {
      extraWhere.type = query.type;
    }
    const page = await this.pagination.paginateWithQuery<Agreement>(
      Agreement,
      query,
      {
        staticWhere:
          Object.keys(staticWhere).length > 0 ? staticWhere : undefined,
        extraWhere,
        searchFields: ["title"],
        defaultSortField: "createdAt",
        include: [
          { model: Franchise, attributes: ['id', 'name'], required: false },
          { model: Franchisee, attributes: ['id', 'name'], required: false },
        ] as any,
      },
    );
    const rows = (page.rows as Agreement[]).map((r) => {
      const fr = (r as any).franchise as { id?: string; name?: string } | null;
      const fe = (r as any).franchisee as { id?: number; name?: string } | null;
      return {
        ...this.rowToProps(r),
        franchise: fr ? { id: fr.id ?? r.franchiseId, name: fr.name?.trim() ?? '' } : null,
        franchisee: fe ? { id: fe.id ?? r.franchiseeId, name: fe.name?.trim() ?? '' } : null,
      };
    });
    return {
      rows,
      total: page.total,
      page: page.page,
      limit: page.limit,
    };
  }

  async findSignedAgreementsForFranchiseDesc(
    franchiseId: string,
  ): Promise<AgreementProps[]> {
    // Surfaces `Valid`, `Approved`, and `Expired` agreements so the franchisee
    // profile's `activePrograms` field covers in-force programs, approved ones
    // awaiting sign+pay, AND expired ones (so the switcher can route to the
    // expired/renew view). The dedup in franchise-network.service prefers
    // Valid/Approved over Expired for the same program, so a fresh renewal
    // never gets shadowed by the lapsed row.
    const rows = await (this.model as typeof Agreement).findAll({
      where: {
        franchiseId,
        status: {
          [Op.in]: [
            AgreementStatus.Valid,
            AgreementStatus.Approved,
            AgreementStatus.Expired,
          ],
        },
      } as any,
      order: [["id", "DESC"]],
    } as any);
    return (rows as Agreement[]).map((r) => this.rowToProps(r));
  }

  async findLatestSignedForFranchiseProgram(
    franchiseId: string,
    programId: number,
  ): Promise<AgreementProps | null> {
    const row = await (this.model as typeof Agreement).findOne({
      where: {
        franchiseId,
        status: AgreementStatus.Valid,
        programId,
      } as any,
      order: [["id", "DESC"]],
    } as any);
    return row ? this.rowToProps(row as Agreement) : null;
  }

  /**
   * Switcher feed: all agreements for one franchise, joined with their program,
   * newest first. Caller scopes by franchiseeId if the consumer is a franchisee.
   * Builds raw rows (does not reconstitute the entity) so legacy rows with
   * unusual state cannot trip domain invariants on a read-only path.
   */
  async findAllForFranchiseSwitcher(
    franchiseId: string,
    franchiseeId?: number,
  ): Promise<SwitcherAgreementRow[]> {
    const where: Record<string, unknown> = { franchiseId };
    if (franchiseeId != null) where.franchiseeId = franchiseeId;
    const rows = await (this.model as typeof Agreement).findAll({
      where: where as any,
      include: [
        {
          association: "program" as const,
          attributes: ["id", "name", "code"],
          required: false,
        },
      ],
      order: [["createdAt", "DESC"]],
    } as any);
    return (rows as Agreement[]).map((row) => {
      const program = (row as any).program as {
        id?: number;
        name?: string;
        code?: string;
      } | null;
      return {
        agreementId: row.id,
        franchiseId: row.franchiseId,
        franchiseeId: row.franchiseeId,
        type: row.type,
        status: row.status,
        signed: row.signed ?? false,
        programId: row.programId ?? null,
        programName: program?.name ?? null,
        programCode: program?.code ?? null,
        title: row.title,
        tenure: row.tenure ?? null,
        expiresAt: row.expiresAt ?? null,
        franchiseeSignedAt: row.franchiseeSignedAt ?? null,
        createdAt: (row as { createdAt?: Date | null }).createdAt ?? null,
        paymentLinked: row.paymentId != null,
      };
    });
  }

  async findAllByFranchiseIdsForAdmin(
    franchiseIds: string[],
  ): Promise<AgreementProps[]> {
    if (!franchiseIds.length) return [];
    const rows = await (this.model as typeof Agreement).findAll({
      where: { franchiseId: { [Op.in]: franchiseIds } } as any,
      order: [
        ["franchiseId", "ASC"],
        ["programId", "ASC"],
        ["id", "DESC"],
      ],
    } as any);
    return (rows as Agreement[]).map((r) => this.rowToProps(r));
  }

  async findPendingForFranchisee(
    franchiseId: string,
    franchiseeId: number,
  ): Promise<AgreementProps[]> {
    const rows = await (this.model as typeof Agreement).findAll({
      where: {
        franchiseId,
        franchiseeId,
        status: {
          [Op.in]: [AgreementStatus.Draft, AgreementStatus.Approved],
        },
      } as any,
      order: [["id", "DESC"]],
    } as any);
    return (rows as Agreement[]).map((r) => this.rowToProps(r));
  }

  async findLatestDraftForFranchise(
    franchiseId: string,
  ): Promise<AgreementProps | null> {
    const row = await (this.model as typeof Agreement).findOne({
      where: { franchiseId, status: AgreementStatus.Draft } as any,
      order: [["id", "DESC"]],
    } as any);
    return row ? this.rowToProps(row as Agreement) : null;
  }

  async findLatestDraftForFranchiseProgram(
    franchiseId: string,
    programId: number,
  ): Promise<AgreementProps | null> {
    const row = await (this.model as typeof Agreement).findOne({
      where: {
        franchiseId,
        status: AgreementStatus.Draft,
        programId,
      } as any,
      order: [["id", "DESC"]],
    } as any);
    return row ? this.rowToProps(row as Agreement) : null;
  }

  async createDraftNewFranchiseApplication(
    input: {
      franchiseId: string;
      franchiseeId: number;
      programId: number;
      title: string;
    },
    t: Transaction,
  ): Promise<AgreementProps> {
    const row = await Agreement.create(
      {
        type: AgreementType.NEW_FRANCHISE,
        status: AgreementStatus.Draft,
        franchiseId: input.franchiseId,
        franchiseeId: input.franchiseeId,
        programId: input.programId,
        title: input.title,
      } as any,
      { transaction: t },
    );
    return this.rowToProps(row as Agreement);
  }

  /** Returns the first active (non-Void, non-Expired) NEW_FRANCHISE or NEW_PROGRAM agreement
   *  for a given franchise + program combo, or null if none exists.
   *  Used to block duplicate program requests. */
  async findActiveByFranchiseAndProgram(
    franchiseId: string,
    programId: number,
  ): Promise<AgreementProps | null> {
    const row = await (this.model as typeof Agreement).findOne({
      where: {
        franchiseId,
        programId,
        type: {
          [Op.in]: [AgreementType.NEW_FRANCHISE, AgreementType.NEW_PROGRAM],
        },
        status: { [Op.notIn]: [AgreementStatus.Void, AgreementStatus.Expired] },
      } as any,
      order: [["id", "DESC"]],
    } as any);
    return row ? this.rowToProps(row as Agreement) : null;
  }

  async findLatestDraftEntityForFranchise(
    franchiseId: string,
    programId?: number,
  ): Promise<AgreementEntity | null> {
    const where: Record<string, unknown> = {
      franchiseId,
      status: AgreementStatus.Draft,
    };
    if (programId != null) where.programId = programId;
    const row = await (this.model as typeof Agreement).findOne({
      where: where as any,
      order: [["id", "DESC"]],
    } as any);
    if (!row) return null;
    if (row.programId == null) return null;
    return AgreementMapper.toDomain(row as Agreement);
  }

  async findLatestCiAgreementByInstructor(
    instructorId: number,
  ): Promise<AgreementProps | null> {
    const row = await Agreement.findOne({
      where: {
        type: AgreementType.CI_AGREEMENT,
        courseInstructorId: instructorId,
      } as any,
      order: [["id", "DESC"]],
    } as any);
    return row ? this.rowToProps(row as Agreement) : null;
  }

  async findLatestSignedCiAgreementByInstructor(
    instructorId: number,
  ): Promise<AgreementProps | null> {
    const row = await Agreement.findOne({
      where: {
        type: AgreementType.CI_AGREEMENT,
        courseInstructorId: instructorId,
        status: AgreementStatus.Valid,
      } as any,
      order: [["id", "DESC"]],
    } as any);
    return row ? this.rowToProps(row as Agreement) : null;
  }

  async findCiAgreementByIdForInstructor(
    id: number,
    instructorId: number,
  ): Promise<AgreementEntity | null> {
    const row = await Agreement.findOne({
      where: {
        id,
        type: AgreementType.CI_AGREEMENT,
        courseInstructorId: instructorId,
      } as any,
    } as any);
    return row ? AgreementMapper.toDomain(row as Agreement) : null;
  }

  async findCiAgreementByIdForFranchisee(
    id: number,
    franchiseeId: number,
  ): Promise<AgreementEntity | null> {
    const row = await Agreement.findOne({
      where: {
        id,
        type: AgreementType.CI_AGREEMENT,
        franchiseeId,
      } as any,
    } as any);
    return row ? AgreementMapper.toDomain(row as Agreement) : null;
  }

  /**
   * All Valid/Suspended agreements with a non-null expiresAt on or before
   * asOf. Carries the party ids so the expiry service can publish one
   * AGREEMENT_EXPIRED event per row after bulkExpire (audit F31).
   */
  async findExpiryCandidates(asOf: Date): Promise<
    Array<{
      id: number;
      franchiseId: string;
      franchiseeId: number;
      programId: number | null;
    }>
  > {
    const rows = await (this.model as typeof Agreement).findAll({
      where: {
        status: { [Op.in]: [AgreementStatus.Valid, AgreementStatus.Suspended] },
        expiresAt: { [Op.lte]: asOf, [Op.ne]: null },
      } as any,
      attributes: ['id', 'franchiseId', 'franchiseeId', 'programId'],
    } as any);
    return (rows as Agreement[]).map((r) => ({
      id: r.id,
      franchiseId: r.franchiseId,
      franchiseeId: r.franchiseeId,
      programId: r.programId ?? null,
    }));
  }

  /** Bulk status lookup keyed by agreement id (franchisee program-request rows). */
  async findStatusesByIds(
    ids: number[],
  ): Promise<Array<{ id: number; status: string }>> {
    if (!ids.length) return [];
    const rows = await (this.model as typeof Agreement).findAll({
      where: { id: { [Op.in]: ids } } as any,
      attributes: ['id', 'status'],
    } as any);
    return (rows as Agreement[]).map((r) => ({ id: r.id, status: r.status }));
  }

  /**
   * Returns the id of an in-flight renewal (Approved or Valid RENEWAL) for a
   * franchise + program, or null. Used to block issuing a second renewal.
   */
  async findActiveRenewalIdForProgram(
    franchiseId: string,
    programId: number,
  ): Promise<number | null> {
    const row = await (this.model as typeof Agreement).findOne({
      where: {
        franchiseId,
        programId,
        type: AgreementType.RENEWAL,
        status: { [Op.in]: [AgreementStatus.Approved, AgreementStatus.Valid] },
      } as any,
      attributes: ["id"],
      order: [["id", "DESC"]],
    } as any);
    return row ? (row as Agreement).id : null;
  }

  /** Bulk-transition agreements to Expired by id list. */
  async bulkExpire(ids: number[]): Promise<void> {
    if (!ids.length) return;
    await (this.model as typeof Agreement).update(
      { status: AgreementStatus.Expired } as any,
      { where: { id: { [Op.in]: ids } } as any },
    );
  }

  async findCiAgreementsForFranchiseePaginated(
    franchiseeId: number,
    query: ListQueryDto,
  ): Promise<{
    rows: AgreementProps[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = await this.pagination.paginateWithQuery<Agreement>(
      Agreement,
      query,
      {
        staticWhere: {
          franchiseeId,
          type: AgreementType.CI_AGREEMENT,
        },
        searchFields: ["title"],
        defaultSortField: "id",
      },
    );
    return {
      rows: (page.rows as Agreement[]).map((row) => this.rowToProps(row)),
      total: page.total,
      page: page.page,
      limit: page.limit,
    };
  }
}
