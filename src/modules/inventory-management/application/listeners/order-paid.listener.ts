import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { OrderManagementOrderPaidEvent } from '@shared/events/domain-events.classes';
import { AllocatePaidOrderService } from '../services/allocate-paid-order.service';

@Injectable()
export class OrderPaidListener {
  constructor(private readonly allocate: AllocatePaidOrderService) {}

  @OnEvent(DomainEvent.ORDER_MANAGEMENT_ORDER_PAID, { async: true })
  async handle(event: OrderManagementOrderPaidEvent) {
    await this.allocate.execute(event);
  }
}
