import { Inject, Injectable } from '@nestjs/common';
import { Op, Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { AgreementStatus } from '@shared/enums/domain.enums';
import { PaginationService } from '@shared/pagination/pagination.service';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { CIAgreementModel } from '../persistence/ci-agreement.model';
import { CIAgreementEntity, CIAgreementProps } from '../../domain/entities/ci-agreement.entity';
import { Franchise } from '@franchise-network/infrastructure/persistence/franchise.model';
import { Franchisee } from '@partner-identity/infrastructure/persistence/franchisee.model';
import { CourseInstructor } from '@course-instructor/infrastructure/persistence/course-instructor.model';

function rowToProps(row: CIAgreementModel): CIAgreementProps {
  return {
    id: row.id,
    franchiseId: row.franchiseId,
    franchiseeId: row.franchiseeId,
    courseInstructorId: row.courseInstructorId,
    programId: row.programId,
    title: row.title,
    tenure: row.tenure,
    ciShare: row.ciShare != null ? Number(row.ciShare) : null,
    ciSigned: row.ciSigned,
    ciSignedAt: row.ciSignedAt,
    franchiseeSigned: row.franchiseeSigned,
    franchiseeSignedAt: row.franchiseeSignedAt,
    dateOfSigning: row.dateOfSigning,
    status: row.status,
    metadata: row.metadata ?? null,
    expiresAt: row.expiresAt,
    createdAt: (row as any).createdAt,
    updatedAt: (row as any).updatedAt,
  };
}

/** Shape returned by the enriched view query (includes joins). */
export interface CIAgreementView extends CIAgreementProps {
  franchiseeName: string;
  centreName: string;
  centreAddress: string;
  instructorName: string;
  instructorAddress: string | null;
  instructorPhone: string | null;
  /** Inherited from course_instructor — set when the CI signed. */
  ciSignature: string | null;
  /** Inherited from franchisee — set when the franchisee signed. */
  franchiseeSignature: string | null;
  /** Standard level durations for ciShare display (matching franchise agreement). */
  levelDurations: { l1: number; l2: number };
}

const INCLUDE_OPTS = [
  { model: Franchise, attributes: ['name', 'address', 'city', 'state'], required: false },
  { model: Franchisee, attributes: ['name', 'communicationAddress', 'franchiseeSignature'], required: false },
  { model: CourseInstructor, attributes: ['name', 'address', 'phone', 'ciSignature'], required: false },
];

/** Flat row shape for the admin CI-agreements list (joined CI + franchise names). */
export interface CIAgreementAdminListItem {
  id: number;
  title: string;
  status: string;
  ciSigned: boolean;
  franchiseeSigned: boolean;
  courseInstructorId: number;
  /** Course-instructor name (joined). */
  ciName: string;
  instructorName: string;
  /** Franchise / centre name (joined). */
  franchiseName: string;
  centreName: string;
  franchiseeName: string;
  franchiseId: string;
  tenure: number | null;
  expiresAt: Date | null;
  createdAt: Date | null;
  metadata: Record<string, unknown> | null;
}

function rowToAdminListItem(row: CIAgreementModel): CIAgreementAdminListItem {
  const view = rowToView(row);
  return {
    id: view.id,
    title: view.title,
    status: view.status,
    ciSigned: view.ciSigned,
    franchiseeSigned: view.franchiseeSigned,
    courseInstructorId: view.courseInstructorId,
    ciName: view.instructorName,
    instructorName: view.instructorName,
    franchiseName: view.centreName,
    centreName: view.centreName,
    franchiseeName: view.franchiseeName,
    franchiseId: view.franchiseId,
    tenure: view.tenure,
    expiresAt: view.expiresAt,
    createdAt: view.createdAt ?? null,
    metadata: view.metadata,
  };
}

function rowToView(row: CIAgreementModel): CIAgreementView {
  const franchise = row.franchise as any;
  const franchisee = row.franchisee as any;
  const ci = row.courseInstructor as any;

  const centreName = franchise?.name?.trim() || '-';
  const centreAddress = [franchise?.address, franchise?.city, franchise?.state]
    .filter((v) => v != null && String(v).trim() !== '')
    .join(', ') || '-';

  return {
    ...rowToProps(row),
    franchiseeName: franchisee?.name?.trim() || '-',
    centreName,
    centreAddress,
    instructorName: ci?.name?.trim() || '-',
    instructorAddress: ci?.address ?? null,
    instructorPhone: ci?.phone ?? null,
    ciSignature: ci?.ciSignature ?? null,
    franchiseeSignature: franchisee?.franchiseeSignature ?? null,
    levelDurations: { l1: 4, l2: 3 },
  };
}

@Injectable()
export class CIAgreementRepository extends BaseRepository<CIAgreementModel, number> {
  constructor(
    @Inject('SEQUELIZE') s: Sequelize,
    private readonly pagination: PaginationService,
  ) {
    super(CIAgreementModel, s);
  }

  /**
   * Create a new CI agreement in Approved status (unsigned, expiresAt null).
   * expiresAt is derived and persisted when the franchisee signs via saveEntity.
   */
  async createCiAgreement(input: {
    franchiseId: string;
    franchiseeId: number;
    courseInstructorId: number;
    programId: number | null;
    title: string;
    tenure?: number | null;
    ciShare?: number | null;
  }): Promise<CIAgreementProps> {
    const row = await CIAgreementModel.create({
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      courseInstructorId: input.courseInstructorId,
      programId: input.programId,
      title: input.title,
      tenure: input.tenure ?? null,
      ciShare: input.ciShare ?? null,
      ciSigned: false,
      franchiseeSigned: false,
    } as any);
    return rowToProps(row as CIAgreementModel);
  }

  async findLatestByInstructor(instructorId: number): Promise<CIAgreementProps | null> {
    const row = await CIAgreementModel.findOne({
      where: { courseInstructorId: instructorId } as any,
      order: [['id', 'DESC']],
    } as any);
    return row ? rowToProps(row as CIAgreementModel) : null;
  }

  /**
   * Batch counterpart to {@link findLatestByInstructor}: latest CI agreement
   * per instructor for a set of ids. Ordered so the first row seen for each
   * instructor is the newest; later (older) rows are skipped. Used by CI list
   * endpoints to derive operational status without an N+1 query.
   */
  async findLatestByInstructorIds(
    instructorIds: number[],
  ): Promise<Map<number, CIAgreementProps>> {
    const out = new Map<number, CIAgreementProps>();
    if (!instructorIds.length) return out;
    const rows = await CIAgreementModel.findAll({
      where: { courseInstructorId: { [Op.in]: instructorIds } } as any,
      order: [
        ['courseInstructorId', 'ASC'],
        ['id', 'DESC'],
      ],
    } as any);
    for (const row of rows as CIAgreementModel[]) {
      if (!out.has(row.courseInstructorId)) {
        out.set(row.courseInstructorId, rowToProps(row));
      }
    }
    return out;
  }

  /**
   * Course-instructor ids whose LATEST CI agreement is Valid (operational).
   * Mirrors `getCiOperationalStatus`'s "latest wins" rule so list, count and
   * per-row badge all agree. `franchiseIds === undefined` → all franchises
   * (super admin); empty array → none; non-empty → scoped to those franchises.
   */
  async findInstructorIdsWithValidAgreement(
    franchiseIds?: string[],
  ): Promise<number[]> {
    if (franchiseIds && franchiseIds.length === 0) return [];
    const where: Record<string, unknown> = {};
    if (franchiseIds) where.franchiseId = { [Op.in]: franchiseIds };
    const rows = await CIAgreementModel.findAll({
      where: where as any,
      attributes: ["id", "courseInstructorId", "status"],
      order: [
        ["courseInstructorId", "ASC"],
        ["id", "DESC"],
      ],
    } as any);
    const seen = new Set<number>();
    const validIds: number[] = [];
    for (const row of rows as CIAgreementModel[]) {
      if (seen.has(row.courseInstructorId)) continue; // first per instructor = latest
      seen.add(row.courseInstructorId);
      if (row.status === AgreementStatus.Valid) {
        validIds.push(row.courseInstructorId);
      }
    }
    return validIds;
  }

  async findViewForInstructor(instructorId: number): Promise<CIAgreementView | null> {
    const row = await CIAgreementModel.findOne({
      where: { courseInstructorId: instructorId } as any,
      order: [['id', 'DESC']],
      include: INCLUDE_OPTS as any,
    } as any);
    return row ? rowToView(row as CIAgreementModel) : null;
  }

  async findEntityByIdForInstructor(
    id: number,
    instructorId: number,
  ): Promise<CIAgreementEntity | null> {
    const row = await CIAgreementModel.findOne({
      where: { id, courseInstructorId: instructorId } as any,
    } as any);
    return row ? CIAgreementEntity.reconstitute(rowToProps(row as CIAgreementModel)) : null;
  }

  async findEntityByIdForFranchisee(
    id: number,
    franchiseeId: number,
  ): Promise<CIAgreementEntity | null> {
    const row = await CIAgreementModel.findOne({
      where: { id, franchiseeId } as any,
    } as any);
    return row ? CIAgreementEntity.reconstitute(rowToProps(row as CIAgreementModel)) : null;
  }

  async findEntityById(id: number): Promise<CIAgreementEntity | null> {
    const row = await CIAgreementModel.findByPk(id);
    return row ? CIAgreementEntity.reconstitute(rowToProps(row as CIAgreementModel)) : null;
  }

  async findViewByIdForFranchisee(
    id: number,
    franchiseeId: number,
  ): Promise<CIAgreementView | null> {
    const row = await CIAgreementModel.findOne({
      where: { id, franchiseeId } as any,
      include: INCLUDE_OPTS as any,
    } as any);
    return row ? rowToView(row as CIAgreementModel) : null;
  }

  async findViewById(id: number): Promise<CIAgreementView | null> {
    const row = await CIAgreementModel.findOne({
      where: { id } as any,
      include: INCLUDE_OPTS as any,
    } as any);
    return row ? rowToView(row as CIAgreementModel) : null;
  }

  async listForFranchisee(
    franchiseeId: number,
    query: ListQueryDto,
  ) {
    const FRANCHISE_INCLUDE = [
      { model: Franchise, attributes: ['name'], required: false },
      { model: CourseInstructor, attributes: ['name'], required: false },
    ];
    const result = await this.pagination.paginateWithQuery<CIAgreementModel>(
      CIAgreementModel,
      query,
      {
        staticWhere: { franchiseeId },
        searchFields: ['title'],
        defaultSortField: 'createdAt',
        include: FRANCHISE_INCLUDE as any,
      },
    );
    return {
      ...result,
      rows: result.rows.map((row) => {
        const r = row as CIAgreementModel;
        return {
          ...rowToProps(r),
          franchiseName: (r.franchise as any)?.name?.trim() ?? null,
          instructorName: (r.courseInstructor as any)?.name?.trim() ?? null,
        };
      }),
    };
  }

  async listForAdmin(
    query: ListQueryDto,
    franchiseIds?: string[] | null,
  ) {
    const staticWhere = franchiseIds ? { franchiseId: franchiseIds } : {};
    const result = await this.pagination.paginateWithQuery<CIAgreementModel>(
      CIAgreementModel,
      query,
      {
        staticWhere,
        searchFields: ['title'],
        defaultSortField: 'createdAt',
        include: INCLUDE_OPTS as any,
      },
    );
    return {
      ...result,
      rows: result.rows.map((row) => rowToAdminListItem(row as CIAgreementModel)),
    };
  }

  /** All Valid/Suspended CI agreements with a non-null expiresAt on or before asOf. */
  async findExpiryCandidates(asOf: Date): Promise<
    Array<{
      id: number;
      courseInstructorId: number;
      franchiseId: string;
    }>
  > {
    const rows = await CIAgreementModel.findAll({
      where: {
        status: { [Op.in]: [AgreementStatus.Valid, AgreementStatus.Suspended] },
        expiresAt: { [Op.lte]: asOf, [Op.ne]: null },
      } as any,
      attributes: ['id', 'courseInstructorId', 'franchiseId'],
    } as any);
    return (rows as CIAgreementModel[]).map((r) => ({
      id: r.id,
      courseInstructorId: r.courseInstructorId,
      franchiseId: r.franchiseId,
    }));
  }

  /** Bulk-transition CI agreements to Expired by id list. */
  async bulkExpire(ids: number[]): Promise<void> {
    if (!ids.length) return;
    await CIAgreementModel.update(
      { status: AgreementStatus.Expired } as any,
      { where: { id: { [Op.in]: ids } } as any },
    );
  }

  async saveEntity(entity: CIAgreementEntity): Promise<CIAgreementProps> {
    const p = entity.toProps();
    await CIAgreementModel.update(
      {
        tenure: p.tenure,
        ciSigned: p.ciSigned,
        ciSignedAt: p.ciSignedAt,
        franchiseeSigned: p.franchiseeSigned,
        franchiseeSignedAt: p.franchiseeSignedAt,
        dateOfSigning: p.dateOfSigning,
        status: p.status,
        metadata: p.metadata,
        expiresAt: p.expiresAt,
      } as any,
      { where: { id: p.id } as any },
    );
    const updated = await CIAgreementModel.findByPk(p.id);
    if (!updated) throw new Error(`CIAgreement ${p.id} not found after update`);
    return rowToProps(updated as CIAgreementModel);
  }
}
