import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { PaymentCapturedEvent } from "@shared/events/domain-events.classes";
import { PaymentType } from "@shared/enums/domain.enums";
import { MarkOrderPaidService } from "../services/mark-order-paid.service";
import { CompleteOrphanOrderPaymentService } from "../services/complete-orphan-order-payment.service";

/**
 * One capture event, two order-side reactions:
 * - ORDER_PAYMENT with an orderId -> mark the order paid.
 * - ORDER_PAYMENT with no orderId (F1: orphaned money) -> complete it
 *   server-side. Idempotence is natural: the service re-checks the row and
 *   the payment claim is atomic, so redelivery is a no-op.
 */
@Injectable()
export class PaymentCapturedListener {
  constructor(
    private readonly markOrderPaid: MarkOrderPaidService,
    private readonly completeOrphan: CompleteOrphanOrderPaymentService,
  ) {}

  @OnEvent(DomainEvent.PAYMENT_CAPTURED, { async: true, suppressErrors: false })
  async handle(event: PaymentCapturedEvent) {
    if (event.paymentType !== PaymentType.ORDER_PAYMENT) return;
    if (event.orderId != null) {
      // No tombstone written here: nothing ever read this key back, so it only
      // grew the table while implying a guard that did not exist. Replay safety
      // comes from MarkOrderPaidService's already-PAID branch and from
      // AllocatePaidOrderService, which records its tombstone inside the same
      // transaction as the balance writes.
      await this.markOrderPaid.execute(event.orderId);
      return;
    }
    await this.completeOrphan.execute(event.paymentId);
  }
}
