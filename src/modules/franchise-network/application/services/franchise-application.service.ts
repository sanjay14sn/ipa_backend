import { forwardRef, Inject, Injectable } from "@nestjs/common";
import { randomBytes } from "crypto";
import * as bcrypt from "bcrypt";
import type { Transaction } from "@sequelize/core";
import { FranchiseRepository } from "../../infrastructure/repositories/franchise.repository";
import { FranchiseeRepository } from "@partner-identity/infrastructure/repositories/franchisee.repository";
import { AdminRepository } from "@platform-admin/infrastructure/repositories/admin.repository";
import { AgreementsService } from "../../../contracting/application/services/agreements.service";
import { FranchiseStatus, FranchiseType } from "@shared/enums/domain.enums";
import {
  generateFranchiseId,
  normalizeFranchiseGeo,
} from "@shared/ids/franchise-geo-ids";
import { ErrorException } from "@shared/errors/error-exception";
import { TransactionService } from "@infra/database/transaction.service";
import { sessionPrincipal } from "@infra/auth/session";
import { SESSION_STORE, SessionStore } from "@infra/auth/session-store";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { FranchiseApplicationSubmittedEvent } from "@shared/events/domain-events.classes";
import { PublicFranchiseApplicationDto } from "../dto/public-franchise-application.dto";
import { ApplyForFranchiseDto } from "../dto/apply-for-franchise.dto";
import type { Franchisee } from "@partner-identity/infrastructure/persistence/franchisee.model";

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

/**
 * THE franchise-application use case (franchise-network owns applications).
 * Two entries into the same flow: {@link submitPublicApplication} (public,
 * unauthenticated — creates the franchisee identity too) and
 * {@link applyAuthenticated} (existing franchisee applies for an additional
 * franchise). Both create a Pending franchise + Draft NEW_FRANCHISE agreement
 * atomically and emit FRANCHISE_APPLICATION_SUBMITTED.
 */
@Injectable()
export class FranchiseApplicationService {
  constructor(
    private readonly franchiseRepo: FranchiseRepository,
    private readonly franchiseeRepo: FranchiseeRepository,
    private readonly transactionService: TransactionService,
    private readonly adminRepo: AdminRepository,
    @Inject(forwardRef(() => AgreementsService))
    private readonly agreements: AgreementsService,
    private readonly outbox: OutboxPublisherService,
    @Inject(SESSION_STORE)
    private readonly sessions: SessionStore,
  ) {}

  private async resolveAssignedAdminId(state: string): Promise<number | null> {
    const regionalAdmin = await this.adminRepo.findActiveStaffByState(state);
    if (regionalAdmin) return regionalAdmin.id;
    const superAdmin = await this.adminRepo.findActiveSuperAdmin();
    return superAdmin?.id ?? null;
  }

  /**
   * Shared tail of both apply paths: insert the Pending franchise row and its
   * Draft NEW_FRANCHISE agreement inside the caller's transaction. The
   * approval flow and the operational-access guard both key off the draft
   * row, so it must exist atomically with the franchise — not via an async
   * listener. The unique-violation catch is the TOCTOU landing for the
   * partial unique index on non-Rejected franchise names.
   */
  private async createFranchiseWithDraftAgreement(
    input: {
      franchiseId: string;
      name: string;
      type: FranchiseType;
      address: string | null;
      city: string;
      state: string;
      pincode: string | null;
      franchiseeId: number;
      assignedAdminId: number | null;
      programId: number;
      duplicateNameMessage: string;
    },
    t: Transaction,
  ): Promise<void> {
    try {
      await this.franchiseRepo.create(
        {
          id: input.franchiseId,
          name: input.name,
          type: input.type,
          status: FranchiseStatus.Pending,
          address: input.address,
          city: input.city,
          state: input.state,
          pincode: input.pincode,
          franchiseeId: input.franchiseeId,
          assignedAdminId: input.assignedAdminId,
          assignedAt: input.assignedAdminId ? new Date() : null,
          assignedByAdminId: null,
        } as any,
        { transaction: t },
      );
    } catch (e: any) {
      if (e?.name === "SequelizeUniqueConstraintError") {
        throw new ErrorException("BAD_REQUEST", input.duplicateNameMessage);
      }
      throw e;
    }

    await this.agreements.createDraftAgreementApplication(
      {
        franchiseId: input.franchiseId,
        franchiseeId: input.franchiseeId,
        programId: input.programId,
        title: `Franchise Agreement ${input.franchiseId}`,
      },
      t,
    );
  }

  private emitApplicationSubmitted(
    franchiseId: string,
    franchisee: { id: number; name: string; email: string },
    programIds: number[],
  ) {
    return this.outbox.publish({
      eventName: DomainEvent.FRANCHISE_APPLICATION_SUBMITTED,
      aggregateName: "franchise",
      aggregateId: franchiseId,
      payload: new FranchiseApplicationSubmittedEvent(
        franchiseId,
        franchisee.id,
        franchisee.name,
        franchisee.email,
        programIds,
      ) as unknown as Record<string, unknown>,
    });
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
        credentialsIssuedAt: null,
        mustChangePassword: false,
      };

      let createdFe: Franchisee;
      if (reactivateFranchiseeId != null) {
        // Reactivation: refresh the burned identity in place — new random
        // hash, no issued credentials — and attach the new franchise to it.
        // `credentialsIssuedAt: null` re-arms the issue-credentials
        // listener's re-entry guard.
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

      await this.createFranchiseWithDraftAgreement(
        {
          franchiseId,
          name: f.name.trim(),
          type: f.type,
          address: f.address?.trim() || null,
          city: f.city.trim(),
          state: f.state.trim(),
          pincode: f.pincode?.trim() || null,
          franchiseeId: createdFe.id,
          assignedAdminId,
          programId,
          // Same generic message as the pre-checks (no oracle on the race path).
          duplicateNameMessage: GENERIC_DUPLICATE_MESSAGE,
        },
        t,
      );

      const franchise = await this.franchiseRepo.findById(franchiseId, {
        transaction: t,
      });
      return { franchisee: createdFe, franchise };
    });

    if (reactivateFranchiseeId != null) {
      // The burned identity may still hold live sessions from its previous
      // life; revoke them so the fresh credentials are the only way in.
      try {
        await this.sessions.revokeAllFor(
          sessionPrincipal("franchisee", reactivateFranchiseeId),
        );
      } catch {
        /* best-effort — the identity was already re-keyed above */
      }
    }

    await this.emitApplicationSubmitted(
      franchiseId,
      result.franchisee,
      f.programIds,
    );

    return {
      franchisee: toFranchiseePublic(result.franchisee),
      franchise: result.franchise,
    };
  }

  /**
   * Authenticated franchisee applies for an additional franchise (already has
   * an account). Creates a pending franchise and one Draft agreement for the
   * requested program — same behavior/validations as the old
   * `applyForFranchise`.
   *
   * Intentional (flagged) behavior change: this path now ALSO emits
   * FRANCHISE_APPLICATION_SUBMITTED with the exact payload the public path
   * emits, so second-franchise applications get the acknowledgement email.
   * Constraint: both entries of the ONE apply use case must produce the same
   * submission event.
   */
  async applyAuthenticated(franchiseeId: number, dto: ApplyForFranchiseDto) {
    const franchisee = await this.franchiseeRepo.findById(franchiseeId);
    if (!franchisee) throw new ErrorException("FRANCHISEE_NOT_FOUND");

    const id = generateFranchiseId(
      normalizeFranchiseGeo({
        type: dto.type,
        state: dto.state,
        pincode: dto.pincode,
      }),
    );
    const assignedAdminId = await this.resolveAssignedAdminId(dto.state);

    const franchise = await this.transactionService.run(async (t) => {
      await this.createFranchiseWithDraftAgreement(
        {
          franchiseId: id,
          name: dto.name,
          type: dto.type,
          address: dto.address ?? null,
          city: dto.city,
          state: dto.state,
          pincode: dto.pincode ?? null,
          franchiseeId,
          assignedAdminId,
          programId: dto.programId,
          duplicateNameMessage: "Franchise name must be unique",
        },
        t,
      );

      return this.franchiseRepo.findById(id, { transaction: t });
    });

    await this.emitApplicationSubmitted(id, franchisee, [dto.programId]);

    return franchise;
  }
}
