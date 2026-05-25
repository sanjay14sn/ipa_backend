import { Injectable } from "@nestjs/common";
import { ErrorException } from "@shared/errors/error-exception";
import { DispatchOrderItemRepository } from "../../infrastructure/repositories/dispatch-order-item.repository";
import { OrderRepository } from "../../infrastructure/repositories/order.repository";
import { ShipmentReadRepository } from "../../infrastructure/repositories/shipment-read.repository";
import { OrderNotFoundError } from "../../order-management.errors";

const BLOCKED_SHIPMENT = new Set(["SHIPPED", "DELIVERED", "CANCELLED"]);

@Injectable()
export class AttachDispatchItemToOrderService {
  constructor(
    private readonly dispatchItems: DispatchOrderItemRepository,
    private readonly orders: OrderRepository,
    private readonly shipments: ShipmentReadRepository,
  ) {}

  async execute(itemId: number, targetOrderId: number): Promise<void> {
    const item = await this.dispatchItems.findById(itemId);
    if (!item) throw new ErrorException("NOT_FOUND", "Dispatch item not found");

    const target = await this.orders.findById(targetOrderId);
    if (!target) throw new OrderNotFoundError();

    if ((item as any).franchiseId !== (target as any).franchiseId) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Item and target order belong to different franchises",
      );
    }

    const shipment = await this.shipments.findByOrderId(targetOrderId);
    if (shipment && BLOCKED_SHIPMENT.has((shipment as any).status)) {
      throw new ErrorException(
        "BAD_REQUEST",
        `Cannot attach to order whose shipment is ${(shipment as any).status}`,
      );
    }

    await this.dispatchItems.updateOrderId(itemId, targetOrderId);
  }
}
