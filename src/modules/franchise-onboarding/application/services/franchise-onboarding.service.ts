import { forwardRef, Inject, Injectable } from "@nestjs/common";
import { randomBytes } from "crypto";
import * as bcrypt from "bcrypt";
import { FranchiseRepository } from "../../infrastructure/repositories/franchise.repository";
import { FranchiseeRepository } from "../../infrastructure/repositories/franchisee.repository";
import { AdminRepository } from "../../../platform-admin/infrastructure/repositories/admin.repository";
import { AgreementsService } from "../../../contracting/application/services/agreements.service";
import { FranchiseStatus } from "@shared/enums/domain.enums";
import {
  generateFranchiseId,
  normalizeFranchiseGeo,
} from "@shared/ids/franchise-geo-ids";
import { ErrorException } from "@shared/errors/error-exception";
import { TransactionService } from "@infra/database/transaction.service";
import { EventPublisher } from "@shared/events/event-publisher";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  FranchiseApplicationSubmittedEvent,
  FranchiseRejectedEvent,
} from "@shared/events/domain-events.classes";
import { PublicFranchiseApplicationDto } from "../dto/public-franchise-application.dto";
import type { Franchisee } from "@partner-identity/infrastructure/persistence/franchisee.model";
import type { AdminJwtPayload } from "@infra/auth/auth.types";

/**
 * Single duplicate-outcome message for the public apply endpoint. Field-
 * specific variants ("name exists" / "email exists" / "phone exists") were an
 * enumeration oracle (audit F16); every duplicate path returns this string.
 */
const GENERIC_DUPLICATE_MESSAGE =
  "An application with these details already exists";

function toFranchiseePublic(fe: Franchisee) {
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
  };
}

@Injectable()
export class FranchiseOnboardingService {
  constructor(
    private readonly franchiseRepo: FranchiseRepository,
    private readonly franchiseeRepo: FranchiseeRepository,
    private readonly transactionService: TransactionService,
    private readonly events: EventPublisher,
    private readonly adminRepo: AdminRepository,
    @Inject(forwardRef(() => AgreementsService))
    private readonly agreements: AgreementsService,
    private readonly outbox: OutboxPublisherService,
  ) {}

  private async resolveAssignedAdminId(state: string): Promise<number | null> {
    const regionalAdmin = await this.adminRepo.findActiveStaffByState(state);
    if (regionalAdmin) return regionalAdmin.id;
    const superAdmin = await this.adminRepo.findActiveSuperAdmin();
    return superAdmin?.id ?? null;
  }

  private assertAdminCanAccessFranchise(
    franchise: { assignedAdminId: number | null },
    admin?: AdminJwtPayload,
  ) {
    if (!admin || admin.adminRole === "super") return;
    if (franchise.assignedAdminId === admin.sub) return;
    throw new ErrorException("FORBIDDEN");
  }

  async submitPublicApplication(dto: PublicFranchiseApplicationDto) {
    const { franchisee: fe, franchise: f } = dto;
    if (f.programIds.length !== 1) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Select exactly one program for a new franchise application",
      );
    }
    const programId = f.programIds[0];
    const email = fe.mail.trim().toLowerCase();
    const phone = fe.phone.trim();

    // One generic message for every duplicate outcome — the previous three
    // field-specific errors were an enumeration oracle on this public,
    // unauthenticated endpoint (audit F16).
    const nameTaken = await this.franchiseRepo.findByNameExcludingRejected(
      f.name.trim(),
    );
    if (nameTaken) {
      throw new ErrorException("BAD_REQUEST", GENERIC_DUPLICATE_MESSAGE);
    }

    const dupMail = await this.franchiseeRepo.findOneByEmail(email);
    const dupPhone = await this.franchiseeRepo.findOneByPhone(phone);

    // F8 reactivation: a franchisee whose EVERY franchise was Rejected may
    // reapply — their existing row is refreshed inside the transaction below
    // instead of erroring out. Any live (non-Rejected) franchise, or an
    // email/phone pair pointing at two different accounts, stays a duplicate.
    let reactivateFranchiseeId: number | null = null;
    if (dupMail || dupPhone) {
      if (dupMail && dupPhone && dupMail.id !== dupPhone.id) {
        throw new ErrorException("BAD_REQUEST", GENERIC_DUPLICATE_MESSAGE);
      }
      const existing = (dupMail ?? dupPhone)!;
      const nonRejected = await this.franchiseRepo.countNonRejectedForFranchisee(
        existing.id,
      );
      if (nonRejected > 0) {
        throw new ErrorException("BAD_REQUEST", GENERIC_DUPLICATE_MESSAGE);
      }
      reactivateFranchiseeId = existing.id;
    }

    const plainPassword = randomBytes(16).toString("hex");
    const password = await bcrypt.hash(plainPassword, 10);
    const franchiseGeo = normalizeFranchiseGeo({
      type: f.type,
      state: f.state,
      pincode: f.pincode,
    });
    const franchiseId = generateFranchiseId(franchiseGeo);
    const assignedAdminId = await this.resolveAssignedAdminId(f.state);

    const result = await this.transactionService.run(async (t) => {
      const profile = {
        name: fe.name.trim(),
        dob: fe.dob.slice(0, 10),
        bloodGroup: fe.bloodGroup?.trim() || null,
        communicationAddress: fe.communicationAddress?.trim() || null,
        city: fe.city?.trim() || null,
        state: fe.state?.trim() || null,
        pincode: fe.pincode?.trim() || null,
        phone,
        email,
        education: fe.education?.trim() || null,
        occupation: fe.occupation?.trim() || null,
        reference: fe.reference?.trim() || null,
        password,
        refreshToken: null,
        credentialsIssuedAt: null,
        mustChangePassword: false,
      };

      let createdFe: Franchisee;
      if (reactivateFranchiseeId != null) {
        // Reactivation: refresh the burned identity in place — new random
        // hash, no issued credentials, no lingering session — and attach the
        // new franchise to it. `credentialsIssuedAt: null` re-arms the
        // issue-credentials listener's re-entry guard.
        await this.franchiseeRepo.update(
          { id: reactivateFranchiseeId } as any,
          profile as any,
          { transaction: t },
        );
        const refreshed = await this.franchiseeRepo.findById(
          reactivateFranchiseeId,
          { transaction: t },
        );
        if (!refreshed) throw new ErrorException("FRANCHISEE_NOT_FOUND");
        createdFe = refreshed;
      } else {
        createdFe = await this.franchiseeRepo.create(profile as any, {
          transaction: t,
        });
      }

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
            assignedAdminId,
            assignedAt: assignedAdminId ? new Date() : null,
            assignedByAdminId: null,
          } as any,
          { transaction: t },
        );
      } catch (e: any) {
        if (e?.name === "SequelizeUniqueConstraintError") {
          // TOCTOU landing for the partial unique index — same generic
          // message as the pre-checks (no oracle on the race path either).
          throw new ErrorException("BAD_REQUEST", GENERIC_DUPLICATE_MESSAGE);
        }
        throw e;
      }

      // Create the Draft NEW_FRANCHISE agreement inside the same transaction,
      // mirroring the authenticated applyForFranchise path. The approval flow
      // and the operational-access guard both key off this row, so it must
      // exist atomically with the franchise — not via an async listener.
      await this.agreements.createDraftAgreementApplication(
        {
          franchiseId,
          franchiseeId: createdFe.id,
          programId,
          title: `Franchise Agreement ${franchiseId}`,
        },
        t,
      );

      const franchise = await this.franchiseRepo.findById(franchiseId, {
        transaction: t,
      });
      return { franchisee: createdFe, franchise };
    });

    await this.outbox.publish({
      eventName: DomainEvent.FRANCHISE_APPLICATION_SUBMITTED,
      aggregateName: "franchise",
      aggregateId: franchiseId,
      payload: new FranchiseApplicationSubmittedEvent(
        franchiseId,
        result.franchisee.id,
        result.franchisee.name,
        result.franchisee.email,
        f.programIds,
      ) as unknown as Record<string, unknown>,
    });

    return {
      franchisee: toFranchiseePublic(result.franchisee),
      franchise: result.franchise,
    };
  }

  async rejectFranchise(
    franchiseId: string,
    adminId: number,
    reason: string,
    adminScope?: AdminJwtPayload,
  ) {
    const f = await this.franchiseRepo.findById(franchiseId);
    if (!f) throw new ErrorException("FRANCHISE_NOT_FOUND");
    this.assertAdminCanAccessFranchise(f, adminScope);
    if (f.status !== FranchiseStatus.Pending) {
      throw new ErrorException(
        "INVALID_STATE",
        "Only pending franchises can be rejected",
      );
    }
    const fe = await this.franchiseeRepo.findById(f.franchiseeId);
    if (!fe) throw new ErrorException("FRANCHISEE_NOT_FOUND");

    await this.franchiseRepo.update(
      { id: franchiseId } as any,
      {
        status: FranchiseStatus.Rejected,
        rejectedBy: adminId,
        rejectedAt: new Date(),
        rejectionReason: reason.trim(),
      } as any,
    );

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
