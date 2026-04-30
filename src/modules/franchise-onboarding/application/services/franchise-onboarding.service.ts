import { Injectable } from '@nestjs/common';
import { randomBytes, randomUUID } from 'crypto';
import * as bcrypt from 'bcrypt';
import { FranchiseRepository } from '../../infrastructure/repositories/franchise.repository';
import { FranchiseeRepository } from '../../infrastructure/repositories/franchisee.repository';
import { FranchiseStatus } from '@shared/enums/domain.enums';
import { ErrorException } from '@shared/errors/error-exception';
import { TransactionService } from '@infra/database/transaction.service';
import { EventPublisher } from '@shared/events/event-publisher';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  FranchiseApplicationSubmittedEvent,
  FranchiseRejectedEvent,
} from '@shared/events/domain-events.classes';
import { PublicFranchiseApplicationDto } from '../dto/public-franchise-application.dto';
import type { Franchisee } from '@partner-identity/infrastructure/persistence/franchisee.model';

function toFranchiseePublic(fe: Franchisee) {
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
export class FranchiseOnboardingService {
  constructor(
    private readonly franchiseRepo: FranchiseRepository,
    private readonly franchiseeRepo: FranchiseeRepository,
    private readonly transactionService: TransactionService,
    private readonly events: EventPublisher,
  ) {}

  async submitPublicApplication(dto: PublicFranchiseApplicationDto) {
    const { franchisee: fe, franchise: f } = dto;
    if (f.programIds.length !== 1) {
      throw new ErrorException(
        'BAD_REQUEST',
        'Select exactly one program for a new franchise application',
      );
    }
    const programId = f.programIds[0];

    const nameTaken = await this.franchiseRepo.findOne({
      name: f.name.trim(),
    } as any);
    if (nameTaken) {
      throw new ErrorException('BAD_REQUEST', 'Franchise name already exists');
    }

    const dupMail = await this.franchiseeRepo.findOneByEmail(
      fe.mail.trim().toLowerCase(),
    );
    if (dupMail) {
      throw new ErrorException(
        'BAD_REQUEST',
        'An account with this email already exists',
      );
    }

    const dupPhone = await this.franchiseeRepo.findOneByPhone(fe.phone.trim());
    if (dupPhone) {
      throw new ErrorException(
        'BAD_REQUEST',
        'An account with this phone already exists',
      );
    }

    const plainPassword = randomBytes(16).toString('hex');
    const password = await bcrypt.hash(plainPassword, 10);
    const franchiseId = randomUUID();

    const result = await this.transactionService.run(async (t) => {
      const createdFe = await this.franchiseeRepo.create(
        {
          name: fe.name.trim(),
          dob: fe.dob.slice(0, 10),
          bloodGroup: fe.bloodGroup?.trim() || null,
          communicationAddress: fe.communicationAddress?.trim() || null,
          phone: fe.phone.trim(),
          email: fe.mail.trim().toLowerCase(),
          education: fe.education?.trim() || null,
          occupation: fe.occupation?.trim() || null,
          reference: fe.reference?.trim() || null,
          password,
          refreshToken: null,
          credentialsIssuedAt: null,
          mustChangePassword: false,
        } as any,
        { transaction: t },
      );

      try {
        await this.franchiseRepo.create(
          {
            id: franchiseId,
            name: f.name.trim(),
            type: f.type,
            status: FranchiseStatus.Pending,
            address: f.address?.trim() || null,
            city: f.city.trim(),
            state: f.state.trim(),
            pincode: f.pincode?.trim() || null,
            franchiseeId: createdFe.id,
            programId,
          } as any,
          { transaction: t },
        );
      } catch (e: any) {
        if (e?.name === 'SequelizeUniqueConstraintError') {
          throw new ErrorException('BAD_REQUEST', 'Franchise name must be unique');
        }
        throw e;
      }

      const franchise = await this.franchiseRepo.findById(franchiseId, {
        transaction: t,
      });
      return { franchisee: createdFe, franchise };
    });

    await this.events.publish(
      DomainEvent.FRANCHISE_APPLICATION_SUBMITTED,
      new FranchiseApplicationSubmittedEvent(
        franchiseId,
        result.franchisee.id,
        result.franchisee.name,
        result.franchisee.email,
        f.programIds,
      ),
    );

    return {
      franchisee: toFranchiseePublic(result.franchisee),
      franchise: result.franchise,
    };
  }

  async rejectFranchise(franchiseId: string, adminId: number, reason: string) {
    const f = await this.franchiseRepo.findById(franchiseId);
    if (!f) throw new ErrorException('FRANCHISE_NOT_FOUND');
    if (f.status !== FranchiseStatus.Pending) {
      throw new ErrorException(
        'INVALID_STATE',
        'Only pending franchises can be rejected',
      );
    }
    const fe = await this.franchiseeRepo.findById(f.franchiseeId);
    if (!fe) throw new ErrorException('FRANCHISEE_NOT_FOUND');

    await this.franchiseRepo.update({ id: franchiseId } as any, {
      status: FranchiseStatus.Rejected,
      rejectedBy: adminId,
      rejectedAt: new Date(),
      rejectionReason: reason.trim(),
    } as any);

    await this.events.publish(
      DomainEvent.FRANCHISE_REJECTED,
      new FranchiseRejectedEvent(
        franchiseId,
        fe.id,
        fe.name,
        fe.email,
        reason.trim(),
      ),
    );

    return this.franchiseRepo.findById(franchiseId);
  }
}

