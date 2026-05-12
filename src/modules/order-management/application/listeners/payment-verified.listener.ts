import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { PaymentVerifiedEvent } from '@shared/events/domain-events.classes';
import { PaymentType } from '@shared/enums/domain.enums';
import { EventIdempotencyRepository } from '@shared/repository/event-idempotency.repository';
import { MarkOrderPaidService } from '../services/mark-order-paid.service';

@Injectable()
export class PaymentVerifiedListener {
  constructor(
    private readonly markOrderPaid: MarkOrderPaidService,
    private readonly idempotency: EventIdempotencyRepository,
  ) {}

  @OnEvent(DomainEvent.PAYMENT_VERIFIED, { async: true })
  async handle(event: PaymentVerifiedEvent) {
    if (event.paymentType !== PaymentType.ORDER_PAYMENT) return;
    if (!event.orderId) return;
    const recorded = await this.idempotency.recordOnce(
      DomainEvent.PAYMENT_VERIFIED,
      String(event.paymentId),
    );
    if (!recorded) return;
    await this.markOrderPaid.execute(event.orderId);
  }
}
