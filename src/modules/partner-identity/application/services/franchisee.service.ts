import { Injectable } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { randomBytes } from "crypto";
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
