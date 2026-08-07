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
import { EventIdempotencyRepository } from "@shared/events/event-idempotency.repository";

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

  @OnEvent(DomainEvent.AGREEMENT_DRAFT_READY, { async: true, suppressErrors: false })
  async handleAgreementDraftReady(event: AgreementDraftReadyEvent) {
    // Composite key: a reactivated franchisee (F8) applies with a NEW
    // franchise id, so their fresh application gets a fresh tombstone — the
    // old `franchiseeId`-only key would have silently starved re-issue. The
    // `credentialsIssuedAt` guard below still prevents double-credentials for
    // a second franchise on an already-credentialed account.
    const recorded = await this.idempotency.recordOnce(
      DomainEvent.AGREEMENT_DRAFT_READY,
      `${event.franchiseId}:${event.franchiseeId}`,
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
        // The issued password is final — the portal has no rotation flow.
        mustChangePassword: false,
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
      ),
    );
  }
}
