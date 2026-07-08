import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { InventoryManagementStockReleasedEvent } from "@shared/events/domain-events.classes";
import { ApplyStockReleaseService } from "../services/apply-stock-release.service";

@Injectable()
export class StockReleasedListener {
  constructor(private readonly applyRelease: ApplyStockReleaseService) {}

  @OnEvent(DomainEvent.INVENTORY_MANAGEMENT_STOCK_RELEASED, { async: true, suppressErrors: false })
  async handle(event: InventoryManagementStockReleasedEvent) {
    await this.applyRelease.execute(event);
  }
}
