import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { InventoryManagementStockBelowReorderPointDetectedEvent } from "@shared/events/domain-events.classes";
import { CreateReplenishmentDraftService } from "../services/create-replenishment-draft.service";

@Injectable()
export class StockBelowReorderPointDetectedListener {
  constructor(
    private readonly createReplenishmentDraft: CreateReplenishmentDraftService,
  ) {}

  @OnEvent(
    DomainEvent.INVENTORY_MANAGEMENT_STOCK_BELOW_REORDER_POINT_DETECTED,
    { async: true, suppressErrors: false },
  )
  async handle(event: InventoryManagementStockBelowReorderPointDetectedEvent) {
    await this.createReplenishmentDraft.execute(event);
  }
}
