import { Injectable } from '@nestjs/common';
import { OrderFulfillmentStatus } from '@shared/enums/domain.enums';
import { OrderRecord } from '@order-management/infrastructure/persistence/order.model';
import { OrderLineRecord } from '@order-management/infrastructure/persistence/order-line.model';
import { InventoryReservation } from '@inventory-management/infrastructure/persistence/inventory-reservation.model';
import { InventoryBalanceRepository } from '@inventory-management/infrastructure/repositories/inventory-balance.repository';
import { ShipmentNotFoundError } from '../../fulfillment.errors';
import { ShipmentRepository } from '../../infrastructure/repositories/shipment.repository';

@Injectable()
export class DeliverShipmentService {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly balances: InventoryBalanceRepository,
  ) {}

  async execute(shipmentId: number) {
    const shipment = await this.shipments.findAggregateById(shipmentId);
    if (!shipment) throw new ShipmentNotFoundError();

    const orderId = shipment.toProps().orderId;

    // 1. Mark shipment as delivered
    await this.shipments.updateAggregate(shipment.deliver());

    // 2. Fetch order lines to know what was reserved
    const lines = await OrderLineRecord.findAll({ where: { orderId } as any });

    // 3. Move reservedQty → fulfilledQty on each line and update inventory balance
    for (const line of lines) {
      const qty = line.reservedQty;
      if (qty > 0) {
        await OrderLineRecord.update(
          { fulfilledQty: line.fulfilledQty + qty, reservedQty: 0 } as any,
          { where: { id: line.id } as any },
        );

        const balance = await this.balances.findByItemAndLocation(
          line.inventoryItemId,
          1,
        );
        if (balance) {
          await this.balances.updateAggregate(balance.fulfill(qty));
        }
      }
    }

    // 4. Release all active inventory reservations for this order
    await InventoryReservation.update(
      { releasedAt: new Date() } as any,
      { where: { orderId, releasedAt: null } as any },
    );

    // 5. Mark the order as delivered
    await OrderRecord.update(
      { fulfillmentStatus: OrderFulfillmentStatus.DELIVERED } as any,
      { where: { id: orderId } as any },
    );

    return this.shipments.findAggregateById(shipmentId);
  }
}
