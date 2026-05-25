import { Injectable } from "@nestjs/common";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { FulfillmentShipmentCreatedEvent } from "@shared/events/domain-events.classes";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { ShipmentStatus } from "@shared/enums/domain.enums";
import { OrderRecord } from "@order-management/infrastructure/persistence/order.model";
import { ShipmentAggregate } from "../../domain/entities/shipment.aggregate";
import {
  OrderNotFoundError,
  ShipmentAlreadyExistsForOrderError,
} from "../../fulfillment.errors";
import { ShipmentRepository } from "../../infrastructure/repositories/shipment.repository";
import { GenerateDeliveryChallanService } from "./generate-delivery-challan.service";

@Injectable()
export class VerifyShipmentService {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly challans: GenerateDeliveryChallanService,
    private readonly outbox: OutboxPublisherService,
  ) {}

  async execute(
    orderId: number,
    verifiedBy: string,
    carrier?: string,
    notes?: string,
  ) {
    const order = await OrderRecord.findByPk(orderId);
    if (!order) throw new OrderNotFoundError();

    const existing = await this.shipments.findAggregateByOrderId(orderId);
    if (existing) throw new ShipmentAlreadyExistsForOrderError();

    const dcPdfPath = await this.challans.execute(orderId, verifiedBy, carrier);
    const trackingNumber = `SHP-${orderId}-${Date.now().toString(36).toUpperCase()}`;
    const verifiedAt = new Date();

    const shipment = ShipmentAggregate.create({
      orderId,
      franchiseId: order.franchiseId,
      franchiseeId: order.franchiseeId,
      status: ShipmentStatus.VERIFIED,
      dcPdfPath,
      trackingNumber,
      carrier,
      notes,
      verifiedBy,
      verifiedAt,
    });

    const saved = await this.shipments.createAggregate(shipment);
    const props = saved.toProps();

    await this.outbox.publish({
      eventName: DomainEvent.FULFILLMENT_SHIPMENT_CREATED,
      aggregateName: "shipment",
      aggregateId: props.id!,
      payload: new FulfillmentShipmentCreatedEvent(
        props.id!,
        props.orderId,
        props.franchiseId,
        props.franchiseeId,
      ) as any,
    });

    return saved;
  }
}
