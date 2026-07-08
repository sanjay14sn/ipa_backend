import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { PaymentVerifiedEvent } from "@shared/events/domain-events.classes";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { ReceivablePlanService } from "../services/receivable-plan.service";

@Injectable()
export class ReceivablesBillingPaymentCapturedListener {
  constructor(private readonly plans: ReceivablePlanService) {}

  @OnEvent(DomainEvent.BILLING_PAYMENT_CAPTURED, { async: true, suppressErrors: false })
  async handle(event: PaymentVerifiedEvent) {
    await this.plans.handlePaymentCaptured(event);
  }
}
