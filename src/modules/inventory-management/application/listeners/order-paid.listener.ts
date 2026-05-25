import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { OrderManagementOrderPaidEvent } from "@shared/events/domain-events.classes";
import { EventIdempotencyRepository } from "@shared/repository/event-idempotency.repository";
import { AllocatePaidOrderService } from "../services/allocate-paid-order.service";

@Injectable()
export class OrderPaidListener {
  constructor(
    private readonly allocate: AllocatePaidOrderService,
    private readonly idempotency: EventIdempotencyRepository,
  ) {}

  @OnEvent(DomainEvent.ORDER_MANAGEMENT_ORDER_PAID, { async: true })
  async handle(event: OrderManagementOrderPaidEvent) {
    const recorded = await this.idempotency.recordOnce(
      DomainEvent.ORDER_MANAGEMENT_ORDER_PAID,
      String(event.orderId),
    );
    if (!recorded) return;
    await this.allocate.execute(event);
  }
}
