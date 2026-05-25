import { Injectable } from '@nestjs/common';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { TransactionService } from '@infra/database/transaction.service';
import { EventPublisher } from '@shared/events/event-publisher';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  CourseInstructorApprovedEvent,
  CourseInstructorCredentialsIssuedEvent,
} from '@shared/events/domain-events.classes';
import { ErrorException } from '@shared/errors/error-exception';
import { CiStatus } from '@shared/enums/domain.enums';
import {
  generateCiInstructorCode,
  normalizeFranchiseGeo,
} from '@shared/ids/franchise-geo-ids';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { CourseInstructorRepository } from '@course-instructor/infrastructure/repositories/course-instructor.repository';
import { CIAgreementsService } from '@contracting/application/services/ci-agreements.service';
import { CITrainingService } from '@ci-training/application/services/ci-training.service';
import { CourseInstructorIdentityRepository } from '@partner-identity/infrastructure/repositories/course-instructor-identity.repository';
import { FranchiseNetworkReadFacade } from '@franchise-network/application/services/franchise-network-read.facade';
import { AcademicCatalogReadFacade } from '@academic-catalog/application/services/academic-catalog-read.facade';
import {
  SetupExistingCIDto,
  SetupExistingCIResult,
} from '../dto/setup-existing-ci.dto';

@Injectable()
export class AdminCISetupService {
  constructor(
    private readonly franchiseReads: FranchiseNetworkReadFacade,
    private readonly ciRepo: CourseInstructorRepository,
    private readonly ciAgreements: CIAgreementsService,
    private readonly ciIdentities: CourseInstructorIdentityRepository,
    private readonly ciTraining: CITrainingService,
    private readonly catalog: AcademicCatalogReadFacade,
    private readonly events: EventPublisher,
    private readonly transactions: TransactionService,
  ) {}

  async setupExisting(
    dto: SetupExistingCIDto,
    admin: AdminJwtPayload,
  ): Promise<SetupExistingCIResult> {
    // ----- Pre-transaction validation -----
    const franchise = await this.franchiseReads.findById(dto.franchiseId);
    if (!franchise) {
      throw new ErrorException('NOT_FOUND', 'Franchise not found');
    }

    if (dto.validity.validUntil <= dto.validity.validFrom) {
      throw new ErrorException(
        'BAD_REQUEST',
        'validUntil must be after validFrom',
      );
    }
    const today = new Date().toISOString().slice(0, 10);
    if (dto.agreementSignedAt > today) {
      throw new ErrorException(
        'BAD_REQUEST',
        'agreementSignedAt cannot be in the future',
      );
    }

    const programLevels = await this.catalog.findTrainingLevelsByProgram(
      dto.programId,
    );
    if (!programLevels.length) {
      throw new ErrorException(
        'BAD_REQUEST',
        'Program has no training levels — cannot back-fill a CI here',
      );
    }
    const levelById = new Map(programLevels.map((l: any) => [l.id, l]));
    const maxDisplayOrder = Math.max(
      ...programLevels.map((l: any) => l.displayOrder),
    );

    if (dto.completedThrough != null) {
      if (
        dto.completedThrough < 1 ||
        dto.completedThrough > maxDisplayOrder
      ) {
        throw new ErrorException(
          'BAD_REQUEST',
          `completedThrough (${dto.completedThrough}) is outside the program's level range 1..${maxDisplayOrder}`,
        );
      }
    }

    // Cross-check: packages containing completed levels must be paid
    if (dto.completedThrough != null) {
      for (const pkg of dto.trainingPackages) {
        const containsCompleted = pkg.trainingLevelIds.some((id) => {
          const level = levelById.get(id) as { displayOrder: number } | undefined;
          return level != null && level.displayOrder <= dto.completedThrough!;
        });
        if (containsCompleted && !pkg.paid) {
          throw new ErrorException(
            'BAD_REQUEST',
            `Package "${pkg.name}" contains completed levels and must be marked paid`,
          );
        }
      }
    }

    const franchiseeId = (franchise as any).franchiseeId as number | undefined;
    if (franchiseeId == null) {
      throw new ErrorException(
        'BAD_REQUEST',
        'Selected franchise has no franchisee assigned',
      );
    }

    const email = dto.ci.email.trim().toLowerCase();

    // ----- Transaction -----
    let pendingCredentialsEvent: CourseInstructorCredentialsIssuedEvent | null = null;
    let pendingApprovedEvent: CourseInstructorApprovedEvent | null = null;

    const result = await this.transactions.run(async (t) => {
      // 1. Create the CI directly in Active state with validity dates set
      const geo = normalizeFranchiseGeo({
        type: (franchise as any).type,
        state: (franchise as any).state,
        pincode: (franchise as any).pincode,
      });
      const instructorCode = generateCiInstructorCode(geo);
      const created = await this.ciRepo.create(
        {
          instructorCode,
          franchiseId: dto.franchiseId,
          programId: dto.programId,
          name: dto.ci.name.trim(),
          dob: dto.ci.dob,
          phone: dto.ci.phone.trim(),
          email,
          address: dto.ci.address.trim(),
          city: dto.ci.city.trim(),
          bloodGroup: dto.ci.bloodGroup,
          education: dto.ci.education.trim(),
          occupation: dto.ci.occupation.trim(),
          reference: dto.ci.reference.trim(),
          validFrom: dto.validity.validFrom,
          expiryDate: dto.validity.validUntil,
          status: CiStatus.Active,
          createdBy: admin.sub,
        } as any,
        { transaction: t },
      );
      const instructorId = (created as any).id as number;

      // 2. Back-sign the CI agreement
      const agreement = await this.ciAgreements.createBackSignedForExistingCI({
        instructorId,
        instructorCode,
        franchiseId: dto.franchiseId,
        franchiseeId,
        programId: dto.programId,
        validFrom: dto.validity.validFrom,
        validUntil: dto.validity.validUntil,
        signedAt: dto.agreementSignedAt,
      });

      // 3. Issue credentials (temp password, bcrypt-hashed, identity row created)
      const plainPassword = randomBytes(8).toString('hex');
      const passwordHash = await bcrypt.hash(plainPassword, 10);
      await this.ciIdentities.create(
        {
          instructorId,
          franchiseId: dto.franchiseId,
          programId: dto.programId,
          email,
          password: passwordHash,
          credentialsIssuedAt: new Date(),
          mustChangePassword: true,
          isActive: true,
          createdBy: admin.sub,
          updatedBy: admin.sub,
        } as any,
        { transaction: t },
      );
      pendingCredentialsEvent = new CourseInstructorCredentialsIssuedEvent(
        instructorId,
        instructorCode,
        email,
        plainPassword,
        true,
      );

      // 4. Assign packages (bootstraps ci_training rows with paid=false, isCompleted=false)
      await this.ciTraining.assignPackagesForApprovedInstructor({
        instructorId,
        adminId: admin.sub,
        packages: dto.trainingPackages.map((p) => ({
          name: p.name,
          code: p.code,
          description: p.description,
          packageOrder: p.packageOrder,
          fee: p.fee,
          trainingLevelIds: p.trainingLevelIds,
        })),
      });

      // 5. Apply completion + paid state
      const packagePaidFlags = new Map(
        dto.trainingPackages.map((p) => [p.packageOrder, p.paid]),
      );
      await this.ciTraining.applyCompletionState({
        instructorId,
        completedThrough: dto.completedThrough,
        packagePaidFlags,
      });

      pendingApprovedEvent = new CourseInstructorApprovedEvent(
        instructorId,
        instructorCode,
        dto.ci.name.trim(),
        email,
        dto.franchiseId,
        franchiseeId,
        dto.programId,
        dto.validity.validFrom,
        dto.validity.validUntil,
      );

      return {
        courseInstructorId: instructorId,
        instructorCode,
        agreementId: agreement.id,
        assignedPackageIds: [] as number[],
      };
    });

    // ----- Post-commit event publishing -----
    if (pendingCredentialsEvent) {
      await this.events.publish(
        DomainEvent.COURSE_INSTRUCTOR_CREDENTIALS_ISSUED,
        pendingCredentialsEvent,
      );
    }
    if (pendingApprovedEvent) {
      await this.events.publish(
        DomainEvent.COURSE_INSTRUCTOR_APPROVED,
        pendingApprovedEvent,
      );
    }

    return result;
  }
}
