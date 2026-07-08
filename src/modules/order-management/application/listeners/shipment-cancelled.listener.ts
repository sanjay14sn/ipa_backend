import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { FulfillmentShipmentCancelledEvent } from "@shared/events/domain-events.classes";
import { ApplyShipmentCancellationService } from "../services/apply-shipment-cancellation.service";

@Injectable()
export class ShipmentCancelledListener {
  constructor(
    private readonly applyShipmentCancellation: ApplyShipmentCancellationService,
  ) {}

  @OnEvent(DomainEvent.FULFILLMENT_SHIPMENT_CANCELLED, { async: true, suppressErrors: false })
  async handle(event: FulfillmentShipmentCancelledEvent) {
    await this.applyShipmentCancellation.execute(event);
  }
}
