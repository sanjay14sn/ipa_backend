import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { PaymentVerifiedEvent } from "@shared/events/domain-events.classes";
import { PaymentType } from "@shared/enums/domain.enums";
import { CompleteOrphanOrderPaymentService } from "../services/complete-orphan-order-payment.service";

/**
 * F1: a captured ORDER_PAYMENT with no orderId is orphaned money — complete it
 * server-side. Idempotence is natural: the service re-checks the row (still
 * Completed + orderId null) and the payment claim is atomic, so redelivery is
 * a no-op once an order is linked or the payment is refunded.
 */
@Injectable()
export class BillingPaymentCapturedListener {
  constructor(
    private readonly completeOrphan: CompleteOrphanOrderPaymentService,
  ) {}

  @OnEvent(DomainEvent.BILLING_PAYMENT_CAPTURED, {
    async: true,
    suppressErrors: false,
  })
  async handle(event: PaymentVerifiedEvent) {
    if (event.paymentType !== PaymentType.ORDER_PAYMENT) return;
    if (event.orderId != null) return;
    await this.completeOrphan.execute(event.paymentId);
  }
}
