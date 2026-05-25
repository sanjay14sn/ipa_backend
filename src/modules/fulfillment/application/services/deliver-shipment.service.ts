import { Injectable } from "@nestjs/common";
import { TransactionService } from "@infra/database/transaction.service";
import { InventoryBalanceRepository } from "@inventory-management/infrastructure/repositories/inventory-balance.repository";
import { InventoryReservationRepository } from "@inventory-management/infrastructure/repositories/inventory-reservation.repository";
import { OrderRepository } from "@order-management/infrastructure/repositories/order.repository";
import { OrderLineRepository } from "@order-management/infrastructure/repositories/order-line.repository";
import { ShipmentNotFoundError } from "../../fulfillment.errors";
import { ShipmentRepository } from "../../infrastructure/repositories/shipment.repository";

@Injectable()
export class DeliverShipmentService {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly balances: InventoryBalanceRepository,
    private readonly reservations: InventoryReservationRepository,
    private readonly orders: OrderRepository,
    private readonly orderLines: OrderLineRepository,
    private readonly transactions: TransactionService,
  ) {}

  async execute(shipmentId: number) {
    return this.transactions.run(async (t) => {
      const shipment = await this.shipments.findAggregateByIdForUpdate(
        shipmentId,
        t,
      );
      if (!shipment) throw new ShipmentNotFoundError();

      const orderId = shipment.toProps().orderId;

      await this.shipments.updateAggregate(shipment.deliver(), {
        transaction: t,
      });

      const lines = await this.orderLines.findByOrderId(orderId, t);

      for (const line of lines) {
        const qty = line.reservedQty;
        if (qty > 0) {
          await this.orderLines.deliverLine(
            line.id,
            qty,
            line.fulfilledQty + qty,
            t,
          );

          const balance = await this.balances.findByItemAndLocationForUpdate(
            line.inventoryItemId,
            1,
            t,
          );
          if (balance) {
            await this.balances.updateAggregate(balance.fulfill(qty), {
              transaction: t,
            });
          }
        }
      }

      await this.reservations.releaseByOrderId(orderId, t);
      await this.orders.markFulfillmentDelivered(orderId, t);

      return this.shipments.findAggregateById(shipmentId);
    });
  }
}
