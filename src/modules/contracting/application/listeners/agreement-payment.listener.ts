import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  PaymentCapturedEvent,
  ReceivablesInitialPayableCollectedEvent,
} from "@shared/events/domain-events.classes";
import { PaymentType } from "@shared/enums/domain.enums";
import { EventIdempotencyRepository } from "@shared/repository/event-idempotency.repository";
import { AgreementsService } from "../services/agreements.service";

const FEE_TYPES: PaymentType[] = [
  PaymentType.FRANCHISE_FEE,
  PaymentType.PROGRAM_FEE,
  PaymentType.RENEWAL_FEE,
];

/**
 * Activation lives with the aggregate owner: a captured lump-sum fee payment
 * (or the receivable plan's initial payable settling) flips the fully-signed
 * APPROVED agreement to ACTIVE via the entity transition. Replaces the old
 * franchise-network franchise-payment listener's cross-context poking.
 */
@Injectable()
export class AgreementPaymentListener {
  private readonly logger = new Logger(AgreementPaymentListener.name);

  constructor(
    private readonly agreements: AgreementsService,
    private readonly idempotency: EventIdempotencyRepository,
  ) {}

  @OnEvent(DomainEvent.PAYMENT_CAPTURED, { async: true })
  async onPaymentCaptured(event: PaymentCapturedEvent): Promise<void> {
    try {
      if (!FEE_TYPES.includes(event.paymentType)) return;
      if (event.agreementId == null) return;
      // Installment payments belong to a receivable item; activation for those
      // flows arrives via RECEIVABLES_INITIAL_PAYABLE_COLLECTED instead.
      if (event.receivableItemId != null) return;
      const fresh = await this.idempotency.recordOnce(
        `${DomainEvent.PAYMENT_CAPTURED}:activate-agreement`,
        String(event.paymentId),
      );
      if (!fresh) return;
      await this.agreements.activateOnFeePayment({
        agreementId: event.agreementId,
        franchiseId: event.franchiseId ?? null,
        franchiseeId: event.franchiseeId ?? null,
      });
    } catch (e) {
      this.logger.error(
        `activate-on-fee-payment failed for payment ${event.paymentId}: ${(e as Error).message}`,
      );
    }
  }

  @OnEvent(DomainEvent.RECEIVABLES_INITIAL_PAYABLE_COLLECTED, { async: true })
  async onInitialPayableCollected(
    event: ReceivablesInitialPayableCollectedEvent,
  ): Promise<void> {
    try {
      const fresh = await this.idempotency.recordOnce(
        `${DomainEvent.RECEIVABLES_INITIAL_PAYABLE_COLLECTED}:activate-agreement`,
        String(event.agreementId),
      );
      if (!fresh) return;
      await this.agreements.activateOnInitialPayableCollected({
        agreementId: event.agreementId,
        franchiseId: event.franchiseId,
        franchiseeId: event.franchiseeId,
      });
    } catch (e) {
      this.logger.error(
        `activate-on-initial-payable failed for agreement ${event.agreementId}: ${(e as Error).message}`,
      );
    }
  }
}
