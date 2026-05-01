import { Injectable } from '@nestjs/common';
import { Op } from '@sequelize/core';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { CiStatus } from '@shared/enums/domain.enums';
import { ErrorException } from '@shared/errors/error-exception';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { PaginationService } from '@shared/pagination/pagination.service';
import { EventPublisher } from '@shared/events/event-publisher';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { CourseInstructorApprovedEvent } from '@shared/events/domain-events.classes';
import { CourseInstructor } from '../../infrastructure/persistence/course-instructor.model';
import { CourseInstructorRepository } from '../../infrastructure/repositories/course-instructor.repository';
import { CourseInstructorMapper } from '../../infrastructure/mappers/course-instructor.mapper';
import { FranchiseNetworkReadFacade } from '@franchise-network/application/services/franchise-network-read.facade';
import { PartnerIdentityReadFacade } from '@partner-identity/application/services/partner-identity-read.facade';
import { ContractingReadFacade } from '@contracting/application/services/contracting-read.facade';
import { CITrainingReadFacade } from '@ci-training/application/services/ci-training-read.facade';

@Injectable()
export class CIService {
  constructor(
    private readonly ciRepo: CourseInstructorRepository,
    private readonly pagination: PaginationService,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
    private readonly events: EventPublisher,
    private readonly identities: PartnerIdentityReadFacade,
    private readonly contracting: ContractingReadFacade,
    private readonly ciTrainingReads: CITrainingReadFacade,
  ) {}

  findById(id: number) {
    return this.ciRepo.findById(id);
  }

  async getForFranchise(id: number, franchiseId: string) {
    const ci = await this.ciRepo.findById(id);
    if (!ci) throw new ErrorException('NOT_FOUND', 'Course instructor not found');
    if (ci.franchiseId !== franchiseId) throw new ErrorException('FORBIDDEN');
    return ci;
  }

  async getOnboardingStatusForFranchise(id: number, franchiseId: string) {
    const ci = await this.getForFranchise(id, franchiseId);
    const [identity, agreement, validNow, training] = await Promise.all([
      this.identities.getCourseInstructorIdentity(ci.id),
      this.contracting.getLatestCiAgreementForInstructor(ci.id),
      this.contracting.isCourseInstructorCurrentlyValid(ci.id),
      this.ciTrainingReads.getInstructorOnboardingTrainingState(ci.id),
    ]);

    return {
      courseInstructor: ci,
      approvalStatus: ci.status,
      credentialsIssued: !!identity?.credentialsIssuedAt,
      agreement: agreement ?? null,
      validNow,
      training,
    };
  }

  async getForAdmin(id: number, _admin: AdminJwtPayload) {
    const ci = await this.ciRepo.findById(id);
    if (!ci) throw new ErrorException('NOT_FOUND', 'Course instructor not found');
    await this.assertAdminScope(ci.franchiseId, _admin);
    return ci;
  }

  private async assertAdminScope(franchiseId: string, admin?: AdminJwtPayload) {
    if (!admin || admin.adminRole === 'super') return;
    const franchise = await this.franchiseReads.findById(franchiseId);
    if (!franchise || franchise.assignedAdminId !== admin.sub) {
      throw new ErrorException('FORBIDDEN');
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
    const code = `CI-${Date.now()}`;
    return this.ciRepo.create({
      instructorCode: code,
      franchiseId: input.franchiseId,
      programId: input.programId,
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
      validFrom: null,
      expiryDate: null,
      status: CiStatus.Pending,
      createdBy: input.franchiseeId,
    } as any);
  }

  async adminApprove(
    id: number,
    adminId: number,
    validity: { validFrom: string; validUntil: string },
    admin?: AdminJwtPayload,
  ) {
    const ci = await this.ciRepo.findById(id);
    if (!ci) throw new ErrorException('NOT_FOUND', 'Course instructor not found');
    await this.assertAdminScope(ci.franchiseId, admin);
    if (validity.validUntil < validity.validFrom) {
      throw new ErrorException(
        'BAD_REQUEST',
        'validUntil must be on or after validFrom',
      );
    }
    const next = CourseInstructorMapper.toDomain(ci).finalizePendingApproval(
      adminId,
      false,
    );
    await this.ciRepo.update(
      { id } as any,
      {
        ...next.toStatusPatch(),
        validFrom: validity.validFrom,
        expiryDate: validity.validUntil,
      } as any,
    );
    const approved = await this.ciRepo.findById(id);
    if (!approved) return null;

    const franchise = await this.franchiseReads.findById(approved.franchiseId);
    if (franchise?.franchiseeId != null) {
      await this.events.publish(
        DomainEvent.COURSE_INSTRUCTOR_APPROVED,
        new CourseInstructorApprovedEvent(
          approved.id,
          approved.instructorCode,
          approved.name,
          approved.email ?? null,
          approved.franchiseId,
          franchise.franchiseeId,
          approved.programId,
          validity.validFrom,
          validity.validUntil,
        ),
      );
    }

    return approved;
  }

  async adminReject(id: number, adminId: number, admin?: AdminJwtPayload) {
    const ci = await this.ciRepo.findById(id);
    if (!ci) throw new ErrorException('NOT_FOUND', 'Course instructor not found');
    await this.assertAdminScope(ci.franchiseId, admin);
    const next = CourseInstructorMapper.toDomain(ci).reject(adminId);
    await this.ciRepo.update({ id } as any, next.toStatusPatch() as any);
    return this.ciRepo.findById(id);
  }

  listForFranchise(franchiseId: string, query: ListQueryDto = {}) {
    const extraWhere: Record<string, unknown> = {};
    if (query.status != null && query.status !== '') {
      extraWhere.status = query.status;
    }
    return this.pagination.paginateWithQuery<CourseInstructor>(CourseInstructor, query, {
      staticWhere: { franchiseId },
      extraWhere,
      searchFields: ['name', 'email', 'phone', 'instructorCode'],
      defaultSortField: 'id',
    });
  }

  listAllForAdmin(query: ListQueryDto = {}, _admin?: AdminJwtPayload) {
    return this.listAllForAdminScoped(query, _admin);
  }

  private async listAllForAdminScoped(
    query: ListQueryDto = {},
    admin?: AdminJwtPayload,
  ) {
    const extraWhere: Record<string, unknown> = {};
    if (query.status != null && query.status !== '') {
      extraWhere.status = query.status;
    }
    const staticWhere: Record<string, unknown> = {};
    const visibleFranchises =
      await this.franchiseReads.listVisibleFranchiseIdsForAdmin(admin);
    if (visibleFranchises) {
      if (!visibleFranchises.length) {
        return {
          rows: [],
          total: 0,
          page: query.page ?? 1,
          limit: query.limit ?? 20,
        };
      }
      staticWhere.franchiseId = { [Op.in]: visibleFranchises };
    }
    const fid = query.franchiseId?.trim();
    if (fid) {
      if (visibleFranchises && !visibleFranchises.includes(fid)) {
        return {
          rows: [],
          total: 0,
          page: query.page ?? 1,
          limit: query.limit ?? 20,
        };
      }
      staticWhere.franchiseId = fid;
    }

    return this.pagination.paginateWithQuery<CourseInstructor>(CourseInstructor, query, {
      staticWhere,
      extraWhere,
      searchFields: ['name', 'email', 'phone', 'instructorCode'],
      defaultSortField: 'id',
    });
  }
}
