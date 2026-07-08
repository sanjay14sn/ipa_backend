import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { FranchiseApprovedEvent } from "@shared/events/domain-events.classes";
import { InventoryQueryService } from "../services/inventory-query.service";
import { FranchiseKitService } from "../services/franchise-kit.service";

@Injectable()
export class FranchiseApprovedListener {
  constructor(
    private readonly queries: InventoryQueryService,
    private readonly franchiseKit: FranchiseKitService,
  ) {}

  @OnEvent(DomainEvent.FRANCHISE_APPROVED, { async: true, suppressErrors: false })
  async handle(event: FranchiseApprovedEvent) {
    await this.queries
      .seedFranchiseProgramKitItems(event.franchiseId, event.programId)
      .catch(() => undefined);
    await this.franchiseKit
      .seedFranchiseKit(event.franchiseId, event.programId)
      .catch(() => undefined);
  }
}
