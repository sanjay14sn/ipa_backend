import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { FranchiseApprovedEvent } from "@shared/events/domain-events.classes";
import { InventoryQueryService } from "../services/inventory-query.service";

@Injectable()
export class FranchiseApprovedListener {
  constructor(private readonly queries: InventoryQueryService) {}

  @OnEvent(DomainEvent.FRANCHISE_APPROVED, { async: true })
  async handle(event: FranchiseApprovedEvent) {
    await this.queries
      .seedFranchiseProgramKitItems(event.franchiseId, event.programId)
      .catch(() => undefined);
  }
}
