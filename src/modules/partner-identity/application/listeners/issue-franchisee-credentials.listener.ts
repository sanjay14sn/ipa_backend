import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import * as bcrypt from "bcrypt";
import { randomBytes } from "crypto";
import { FranchiseeRepository } from "../../infrastructure/repositories/franchisee.repository";
import { EventPublisher } from "@shared/events/event-publisher";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  AgreementDraftReadyEvent,
  FranchiseeCredentialsIssuedEvent,
} from "@shared/events/domain-events.classes";
import { EventIdempotencyRepository } from "@shared/repository/event-idempotency.repository";

@Injectable()
export class IssueFranchiseeCredentialsListener {
  constructor(
    private readonly franchisees: FranchiseeRepository,
    private readonly events: EventPublisher,
    private readonly idempotency: EventIdempotencyRepository,
  ) {}

  private issueTempPassword(): string {
    return randomBytes(8).toString("hex");
  }

  @OnEvent(DomainEvent.AGREEMENT_DRAFT_READY, { async: true })
  async handleAgreementDraftReady(event: AgreementDraftReadyEvent) {
    const recorded = await this.idempotency.recordOnce(
      DomainEvent.AGREEMENT_DRAFT_READY,
      String(event.franchiseeId),
    );
    if (!recorded) return;
    const franchisee = await this.franchisees.findById(event.franchiseeId);
    if (!franchisee) return;
    if (franchisee.credentialsIssuedAt) return;

    const plainPassword = this.issueTempPassword();
    const password = await bcrypt.hash(plainPassword, 10);
    const issuedAt = new Date();

    await this.franchisees.update(
      { id: franchisee.id } as any,
      {
        password,
        credentialsIssuedAt: issuedAt,
        mustChangePassword: true,
      } as any,
    );

    await this.events.publish(
      DomainEvent.FRANCHISEE_CREDENTIALS_ISSUED,
      new FranchiseeCredentialsIssuedEvent(
        event.franchiseId,
        franchisee.id,
        franchisee.name,
        franchisee.email,
        plainPassword,
        true,
      ),
    );
  }
}
