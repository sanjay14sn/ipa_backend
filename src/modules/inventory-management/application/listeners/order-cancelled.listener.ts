import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { OrderManagementOrderCancelledEvent } from "@shared/events/domain-events.classes";
import { ReleaseCancelledOrderService } from "../services/release-cancelled-order.service";

@Injectable()
export class OrderCancelledListener {
  constructor(private readonly release: ReleaseCancelledOrderService) {}

  @OnEvent(DomainEvent.ORDER_MANAGEMENT_ORDER_CANCELLED, { async: true, suppressErrors: false })
  async handle(event: OrderManagementOrderCancelledEvent) {
    await this.release.execute(event);
  }
}
