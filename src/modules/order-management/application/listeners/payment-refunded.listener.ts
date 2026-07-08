import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { BillingPaymentRefundedEvent } from "@shared/events/domain-events.classes";
import { MarkOrderRefundedService } from "../services/mark-order-refunded.service";

@Injectable()
export class PaymentRefundedListener {
  constructor(private readonly markOrderRefunded: MarkOrderRefundedService) {}

  @OnEvent(DomainEvent.BILLING_PAYMENT_REFUNDED, {
    async: true,
    suppressErrors: false,
  })
  async handle(event: BillingPaymentRefundedEvent) {
    await this.markOrderRefunded.execute(event.orderId ?? null);
  }
}
