import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { InventoryManagementOrderAllocatedEvent } from "@shared/events/domain-events.classes";
import { ApplyOrderAllocationService } from "../services/apply-order-allocation.service";

@Injectable()
export class OrderAllocatedListener {
  constructor(private readonly applyAllocation: ApplyOrderAllocationService) {}

  @OnEvent(DomainEvent.INVENTORY_MANAGEMENT_ORDER_ALLOCATED, { async: true, suppressErrors: false })
  async handle(event: InventoryManagementOrderAllocatedEvent) {
    await this.applyAllocation.execute(event);
  }
}
