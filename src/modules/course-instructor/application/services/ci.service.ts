import { Injectable, Inject, forwardRef } from '@nestjs/common';
import { Op } from '@sequelize/core';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { CiStatus } from '@shared/enums/domain.enums';
import { ErrorException } from '@shared/errors/error-exception';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { PaginationService } from '@shared/pagination/pagination.service';
import { EventPublisher } from '@shared/events/event-publisher';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  CourseInstructorApprovedEvent,
  CourseInstructorCredentialsIssuedEvent,
} from '@shared/events/domain-events.classes';
import { CourseInstructor } from '../../infrastructure/persistence/course-instructor.model';
import { CITraining } from '@ci-training/infrastructure/persistence/ci-training.model';
import { CourseInstructorRepository } from '../../infrastructure/repositories/course-instructor.repository';
import { CourseInstructorMapper } from '../../infrastructure/mappers/course-instructor.mapper';
import { FranchiseNetworkReadFacade } from '@franchise-network/application/services/franchise-network-read.facade';
import { PartnerIdentityReadFacade } from '@partner-identity/application/services/partner-identity-read.facade';
import { CourseInstructorIdentityRepository } from '@partner-identity/infrastructure/repositories/course-instructor-identity.repository';
import { ContractingReadFacade } from '@contracting/application/services/contracting-read.facade';
import { CIAgreementsService } from '@contracting/application/services/ci-agreements.service';
import { CITrainingService } from '@ci-training/application/services/ci-training.service';
import { CITrainingReadFacade } from '@ci-training/application/services/ci-training-read.facade';
import { ApproveCiTrainingPackageDto } from '../dto/approve-ci-application.dto';

@Injectable()
export class CIService {
  constructor(
    private readonly ciRepo: CourseInstructorRepository,
    private readonly pagination: PaginationService,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
    private readonly events: EventPublisher,
    private readonly identities: PartnerIdentityReadFacade,
    private readonly ciIdentities: CourseInstructorIdentityRepository,
    private readonly contracting: ContractingReadFacade,
    private readonly ciAgreements: CIAgreementsService,
    @Inject(forwardRef(() => CITrainingService))
    private readonly ciTraining: CITrainingService,
    private readonly ciTrainingReads: CITrainingReadFacade,
  ) {}

  private issueTempPassword(): string {
    return randomBytes(8).toString('hex');
  }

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

  async getAgreementForAdmin(id: number, admin: AdminJwtPayload) {
    const ci = await this.getForAdmin(id, admin);
    return this.ciAgreements.getForInstructor(ci.id);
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
    trainingPackages: ApproveCiTrainingPackageDto[] = [],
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
    const next = CourseInstructorMapper.toDomain(ci).approve(adminId);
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
    await this.ciTraining.assignPackagesForApprovedInstructor({
      instructorId: approved.id,
      adminId,
      packages: trainingPackages,
    });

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

  async adminResendCredentialsEmailInDev(id: number, admin: AdminJwtPayload) {
    if (process.env.NODE_ENV === 'production') {
      throw new ErrorException(
        'FORBIDDEN',
        'Resend credentials email is allowed only in development',
      );
    }

    const ci = await this.ciRepo.findById(id);
    if (!ci) throw new ErrorException('NOT_FOUND', 'Course instructor not found');
    await this.assertAdminScope(ci.franchiseId, admin);

    if (ci.status === CiStatus.Pending || ci.status === CiStatus.Rejected) {
      throw new ErrorException(
        'INVALID_STATE',
        'Only approved course instructors can receive credentials',
      );
    }

    const email = ci.email?.trim().toLowerCase();
    if (!email) {
      throw new ErrorException(
        'BAD_REQUEST',
        'Course instructor email is missing',
      );
    }

    const plainPassword = this.issueTempPassword();
    const password = await bcrypt.hash(plainPassword, 10);
    const existing = await this.identities.getCourseInstructorIdentity(ci.id);

    const payload = {
      instructorId: ci.id,
      franchiseId: ci.franchiseId,
      programId: ci.programId,
      email,
      password,
      credentialsIssuedAt: new Date(),
      mustChangePassword: true,
      isActive: true,
      updatedBy: admin.sub,
    } as any;

    if (existing) {
      await this.ciIdentities.update({ id: existing.id } as any, payload);
    } else {
      await this.ciIdentities.create({
        ...payload,
        createdBy: admin.sub,
      } as any);
    }

    await this.events.publish(
      DomainEvent.COURSE_INSTRUCTOR_CREDENTIALS_ISSUED,
      new CourseInstructorCredentialsIssuedEvent(
        ci.id,
        ci.instructorCode,
        email,
        plainPassword,
        true,
      ),
    );

    return { ok: true };
  }

  async listForFranchise(franchiseId: string, query: ListQueryDto = {}) {
    const extraWhere: Record<string, unknown> = {};
    if (query.status != null && query.status !== '') {
      extraWhere.status = query.status;
    }
    const result = await this.pagination.paginateWithQuery<CourseInstructor>(CourseInstructor, query, {
      staticWhere: { franchiseId },
      extraWhere,
      searchFields: ['name', 'email', 'phone', 'instructorCode'],
      defaultSortField: 'id',
      include: [
        {
          model: CITraining,
          required: false,
          where: { isActive: true, isCompleted: false },
        } as any,
      ],
    });
    const rows = result.rows.map((ci) => {
      const activeTraining = (ci as any).trainings?.[0] as CITraining | undefined;
      const json = (ci as any).toJSON();
      delete json.trainings;
      return { ...json, materialsOrdered: activeTraining?.materialsOrdered ?? false };
    });
    return { ...result, rows };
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
