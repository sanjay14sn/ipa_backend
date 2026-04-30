import { Injectable } from '@nestjs/common';
import { InventoryManagementOrderBackorderedEvent } from '@shared/events/domain-events.classes';
import { OrderNotFoundError } from '../../order-management.errors';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';

@Injectable()
export class ApplyOrderBackorderService {
  constructor(private readonly orders: OrderRepository) {}

  async execute(event: InventoryManagementOrderBackorderedEvent) {
    const order = await this.orders.findAggregateById(event.orderId);
    if (!order) throw new OrderNotFoundError();
    return this.orders.updateAggregate(order.applyAllocation(event.items));
  }
}
