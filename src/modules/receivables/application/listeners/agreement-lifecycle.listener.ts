import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { AgreementLifecycleEvent } from "@shared/events/domain-events.classes";
import { EventIdempotencyRepository } from "@shared/events/event-idempotency.repository";
import { ReceivablePlanService } from "../services/receivable-plan.service";

/**
 * Receivable plans follow the agreement lifecycle (audit C3):
 * - SUPERSEDED (live predecessor replaced — CI renewals): resolve the
 *   predecessor plan per the admin's carry/cancel policy.
 * - VOIDED: cancel unsettled items + close the plan.
 * - EXPIRED (no successor yet): freeze — items go inert until a renewal's
 *   carry/cancel or a void resolves them.
 * The FRANCHISE/PROGRAM renewal path (EXPIRED predecessor) carries its policy
 * on AGREEMENT_ISSUED and is handled by ensurePlanForIssuedAgreement.
 */
@Injectable()
export class ReceivablesAgreementLifecycleListener {
  private readonly logger = new Logger(
    ReceivablesAgreementLifecycleListener.name,
  );

  constructor(
    private readonly plans: ReceivablePlanService,
    private readonly idempotency: EventIdempotencyRepository,
  ) {}

  @OnEvent(DomainEvent.AGREEMENT_SUPERSEDED, { async: true })
  async onSuperseded(event: AgreementLifecycleEvent): Promise<void> {
    try {
      const fresh = await this.idempotency.recordOnce(
        `${DomainEvent.AGREEMENT_SUPERSEDED}:receivables`,
        String(event.agreementId),
      );
      if (!fresh) return;
      await this.plans.resolvePredecessorPlan({
        predecessorAgreementId: event.agreementId,
        policy: event.unpaidItemsPolicy ?? "carry",
        successorAgreementId: event.successorAgreementId ?? null,
        reason: event.cancelReason ?? null,
      });
    } catch (e) {
      this.logger.error(
        `supersession plan resolution failed for agreement ${event.agreementId}: ${(e as Error).message}`,
      );
    }
  }

  @OnEvent(DomainEvent.AGREEMENT_VOIDED, { async: true })
  async onVoided(event: AgreementLifecycleEvent): Promise<void> {
    try {
      const fresh = await this.idempotency.recordOnce(
        `${DomainEvent.AGREEMENT_VOIDED}:receivables`,
        String(event.agreementId),
      );
      if (!fresh) return;
      // successorAgreementId rides the void event only for void-with-carry
      // (CI ownership transfer). Plain voids leave it null and default to
      // cancel, exactly as before.
      await this.plans.resolvePredecessorPlan({
        predecessorAgreementId: event.agreementId,
        policy: event.unpaidItemsPolicy ?? "cancel",
        successorAgreementId: event.successorAgreementId ?? null,
        reason: event.cancelReason ?? event.reason ?? null,
      });
    } catch (e) {
      this.logger.error(
        `void plan resolution failed for agreement ${event.agreementId}: ${(e as Error).message}`,
      );
    }
  }

  @OnEvent(DomainEvent.AGREEMENT_EXPIRED, { async: true })
  async onExpired(event: AgreementLifecycleEvent): Promise<void> {
    try {
      const fresh = await this.idempotency.recordOnce(
        `${DomainEvent.AGREEMENT_EXPIRED}:receivables-freeze`,
        String(event.agreementId),
      );
      if (!fresh) return;
      await this.plans.freezePlanForAgreement(event.agreementId);
    } catch (e) {
      this.logger.error(
        `expiry plan freeze failed for agreement ${event.agreementId}: ${(e as Error).message}`,
      );
    }
  }
}
