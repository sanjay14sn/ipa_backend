import { OrderAggregate } from '../entities/order.aggregate';

export interface IOrderRepository {
  create(order: OrderAggregate): Promise<OrderAggregate>;
  findById(id: number): Promise<OrderAggregate | null>;
  update(order: OrderAggregate): Promise<OrderAggregate>;
}
