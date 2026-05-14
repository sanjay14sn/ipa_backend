import { Injectable } from '@nestjs/common';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { InventoryManagementStockBelowReorderPointDetectedEvent } from '@shared/events/domain-events.classes';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { InventoryBalance } from '../../infrastructure/persistence/inventory-balance.model';
import { InventoryItem } from '../../infrastructure/persistence/inventory-item.model';

@Injectable()
export class RunStockMonitoringService {
  constructor(private readonly outbox: OutboxPublisherService) {}

  async execute() {
    const balances = await InventoryBalance.findAll();
    const triggered = [];

    for (const balance of balances) {
      const item = await InventoryItem.findByPk(balance.inventoryItemId);
      if (!item) continue;
      const availableQty = balance.onHandQty - balance.reservedQty;
      if (availableQty > item.reorderPoint) continue;

      const event = new InventoryManagementStockBelowReorderPointDetectedEvent(
        item.id,
        item.name,
        'MAIN_WH',
        availableQty,
        item.reorderPoint,
      );

      await this.outbox.publish({
        eventName:
          DomainEvent.INVENTORY_MANAGEMENT_STOCK_BELOW_REORDER_POINT_DETECTED,
        aggregateName: 'inventory-item',
        aggregateId: item.id,
        payload: event as any,
      });
      triggered.push(event);
    }

    return triggered;
  }
}
