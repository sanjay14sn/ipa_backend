import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { ShipmentStatus } from "@shared/enums/domain.enums";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { OrderManagementOrderCancelledEvent } from "@shared/events/domain-events.classes";
import { CancelShipmentService } from "../services/cancel-shipment.service";
import { ShipmentRepository } from "../../infrastructure/repositories/shipment.repository";

@Injectable()
export class OrderCancelledListener {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly cancelShipment: CancelShipmentService,
  ) {}

  @OnEvent(DomainEvent.ORDER_MANAGEMENT_ORDER_CANCELLED, { async: true, suppressErrors: false })
  async handle(event: OrderManagementOrderCancelledEvent) {
    const shipment = await this.shipments.findAggregateByOrderId(event.orderId);
    if (!shipment) return;

    const props = shipment.toProps();
    if (props.status !== ShipmentStatus.VERIFIED) return;

    await this.cancelShipment.execute(props.id!);
  }
}
