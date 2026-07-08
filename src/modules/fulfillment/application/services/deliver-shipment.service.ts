import { Injectable } from "@nestjs/common";
import { ErrorException } from "@shared/errors/error-exception";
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

      // Decrement at the warehouse the allocation actually reserved at
      // (persisted on the order, F29); legacy rows without it fall back to
      // location 1, the historical default.
      const order = await this.orders.findAggregateById(orderId, {
        transaction: t,
      });
      const locationId = order?.toProps().allocationLocationId ?? 1;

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
            locationId,
            t,
          );
          if (!balance) {
            // Silently skipping here is how phantom stock accumulated (F29):
            // shipped goods never left the books. Fail loudly — the txn rolls
            // the whole delivery back.
            throw new ErrorException(
              "INVALID_STATE",
              `No inventory balance for item ${line.inventoryItemId} at location ${locationId} — cannot record delivery`,
            );
          }
          await this.balances.updateAggregate(balance.fulfill(qty), {
            transaction: t,
          });
        }
      }

      await this.reservations.releaseByOrderId(orderId, t);
      await this.orders.markFulfillmentDelivered(orderId, t);

      return this.shipments.findAggregateById(shipmentId);
    });
  }
}
