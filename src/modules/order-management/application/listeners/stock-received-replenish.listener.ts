import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { InventoryManagementStockReceivedEvent } from "@shared/events/domain-events.classes";
import { ReplenishBackordersAfterStockReceivedService } from "../services/replenish-backorders-after-stock-received.service";

@Injectable()
export class StockReceivedReplenishListener {
  constructor(
    private readonly replenish: ReplenishBackordersAfterStockReceivedService,
  ) {}

  @OnEvent(DomainEvent.INVENTORY_MANAGEMENT_STOCK_RECEIVED, { async: true, suppressErrors: false })
  async handle(event: InventoryManagementStockReceivedEvent) {
    await this.replenish.execute(event);
  }
}
