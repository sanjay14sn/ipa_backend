import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { InventoryManagementOrderBackorderedEvent } from "@shared/events/domain-events.classes";
import { ApplyOrderBackorderService } from "../services/apply-order-backorder.service";

@Injectable()
export class OrderBackorderedListener {
  constructor(private readonly applyBackorder: ApplyOrderBackorderService) {}

  @OnEvent(DomainEvent.INVENTORY_MANAGEMENT_ORDER_BACKORDERED, { async: true, suppressErrors: false })
  async handle(event: InventoryManagementOrderBackorderedEvent) {
    await this.applyBackorder.execute(event);
  }
}
