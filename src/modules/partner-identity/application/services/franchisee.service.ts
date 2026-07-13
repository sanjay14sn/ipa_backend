import { Injectable } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { randomBytes } from "crypto";
import type { Transaction } from "@sequelize/core";
import { FranchiseeRepository } from "../../infrastructure/repositories/franchisee.repository";
import { FranchiseRepository } from "../../../franchise-network/infrastructure/repositories/franchise.repository";
import { ErrorException } from "@shared/errors/error-exception";
import { FranchiseStatus } from "@shared/enums/domain.enums";
import { EventPublisher } from "@shared/events/event-publisher";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { FranchiseeCredentialsIssuedEvent } from "@shared/events/domain-events.classes";
import type { AdminJwtPayload } from "@infra/auth/auth.types";

@Injectable()
export class FranchiseeService {
  constructor(
    private readonly repo: FranchiseeRepository,
    private readonly franchiseRepo: FranchiseRepository,
    private readonly events: EventPublisher,
  ) {}

  findById(id: number) {
    return this.repo.findById(id);
  }

  findByEmail(email: string) {
    return this.repo.findOne({ email } as any);
  }

  /**
   * Admin back-fill provisioning port: partner-identity owns the franchisee
   * insert. Creates the identity with a temp password inside the caller's
   * transaction and returns the plaintext so the ORCHESTRATOR can emit the
   * credentials email post-commit (the plaintext must never persist in an
   * outbox row). `mustChangePassword: true` forces a rotation on first login;
   * `credentialsIssuedAt: null` arms the issue-credentials listener guard.
   */
  async createProvisionedFranchisee(
    input: {
      name: string;
      dob: string;
      bloodGroup?: string | null;
      communicationAddress: string;
      city: string;
      state: string;
      pincode: string;
      phone: string;
      email: string;
      education?: string | null;
      occupation?: string | null;
      reference?: string | null;
    },
    opts: { transaction: Transaction },
  ): Promise<{ id: number; name: string; email: string; plainPassword: string }> {
    const t = opts.transaction;
    const email = input.email.trim().toLowerCase();
    const phone = input.phone.trim();

    const dupEmail = await this.repo.findOne({ email } as any, {
      transaction: t,
    } as any);
    if (dupEmail) {
      throw new ErrorException(
        "BAD_REQUEST",
        "An account with this email already exists",
      );
    }
    const dupPhone = await this.repo.findOne({ phone } as any, {
      transaction: t,
    } as any);
    if (dupPhone) {
      throw new ErrorException(
        "BAD_REQUEST",
        "An account with this phone already exists",
      );
    }

    const plainPassword = randomBytes(12).toString("hex");
    const passwordHash = await bcrypt.hash(plainPassword, 10);

    const row = await this.repo.create(
      {
        name: input.name.trim(),
        dob: input.dob.slice(0, 10),
        bloodGroup: input.bloodGroup?.trim() || null,
        communicationAddress: input.communicationAddress.trim(),
        city: input.city.trim(),
        state: input.state.trim(),
        pincode: input.pincode.trim(),
        phone,
        email,
        education: input.education?.trim() || null,
        occupation: input.occupation?.trim() || null,
        reference: input.reference?.trim() || null,
        password: passwordHash,
        refreshToken: null,
        credentialsIssuedAt: null,
        mustChangePassword: true,
      } as any,
      { transaction: t },
    );

    return {
      id: row.id,
      name: row.name,
      email: row.email,
      plainPassword,
    };
  }

  /** Profile without franchise-network aggregate; compose in controller. */
  async meProfile(franchiseeId: number) {
    const f = await this.repo.findById(franchiseeId);
    if (!f) throw new ErrorException("FRANCHISEE_NOT_FOUND");
    const { password, refreshToken, ...rest } = f.get({ plain: true }) as any;
    const mail = rest.mail ?? rest.email ?? "";
    return {
      ...rest,
      mail,
      email: rest.email ?? mail,
    };
  }

  /**
   * Manual recovery valve for a lost/failed credential email (audit F5):
   * regenerates a temporary password for the franchise's owner and re-sends
   * the credential email via the bare event pipeline (the plaintext password
   * must never persist in an outbox row). Deliberately NO idempotency
   * tombstone and NO `credentialsIssuedAt` guard — this must work no matter
   * which original issuing path ran (or half-ran).
   */
  async adminResendCredentials(franchiseId: string, admin?: AdminJwtPayload) {
    const franchise = await this.franchiseRepo.findById(franchiseId);
    if (!franchise) throw new ErrorException("FRANCHISE_NOT_FOUND");
    if (admin && admin.adminRole !== "super") {
      if (franchise.assignedAdminId !== admin.sub) {
        throw new ErrorException("FORBIDDEN");
      }
    }
    if (franchise.status !== FranchiseStatus.Approved) {
      throw new ErrorException(
        "INVALID_STATE",
        "Credentials can only be resent for an approved franchise",
      );
    }

    const franchisee = await this.repo.findById(franchise.franchiseeId);
    if (!franchisee) throw new ErrorException("FRANCHISEE_NOT_FOUND");

    const plainPassword = randomBytes(8).toString("hex");
    const password = await bcrypt.hash(plainPassword, 10);

    await this.repo.update(
      { id: franchisee.id } as any,
      {
        password,
        credentialsIssuedAt: new Date(),
        mustChangePassword: true,
      } as any,
    );

    await this.events.publish(
      DomainEvent.FRANCHISEE_CREDENTIALS_ISSUED,
      new FranchiseeCredentialsIssuedEvent(
        franchiseId,
        franchisee.id,
        franchisee.name,
        franchisee.email,
        plainPassword,
        true,
      ),
    );

    return { ok: true };
  }
}
