import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { PaymentCapturedEvent } from "@shared/events/domain-events.classes";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { ReceivablePlanService } from "../services/receivable-plan.service";

@Injectable()
export class ReceivablesBillingPaymentCapturedListener {
  constructor(private readonly plans: ReceivablePlanService) {}

  @OnEvent(DomainEvent.PAYMENT_CAPTURED, { async: true, suppressErrors: false })
  async handle(event: PaymentCapturedEvent) {
    await this.plans.handlePaymentCaptured(event);
  }
}
