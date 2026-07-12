import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { AgreementLifecycleEvent } from "@shared/events/domain-events.classes";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { ReceivablePlanService } from "../services/receivable-plan.service";

@Injectable()
export class ReceivablesAgreementIssuedListener {
  constructor(private readonly plans: ReceivablePlanService) {}

  @OnEvent(DomainEvent.AGREEMENT_ISSUED, { async: true, suppressErrors: false })
  async handle(event: AgreementLifecycleEvent) {
    await this.plans.ensurePlanForIssuedAgreement(event.agreementId);
  }
}
