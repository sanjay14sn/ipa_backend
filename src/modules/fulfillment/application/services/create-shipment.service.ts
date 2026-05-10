import { Injectable } from '@nestjs/common';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  FulfillmentShipmentCreatedEvent,
  OrderManagementOrderReadyToShipEvent,
} from '@shared/events/domain-events.classes';
import { OrderLifecycleStatus, ShipmentStatus } from '@shared/enums/domain.enums';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { OrderRecord } from '@order-management/infrastructure/persistence/order.model';
import { ShipmentAggregate } from '../../domain/entities/shipment.aggregate';
import { ShipmentAlreadyExistsForOrderError } from '../../fulfillment.errors';
import { ShipmentRepository } from '../../infrastructure/repositories/shipment.repository';
import { GenerateDeliveryChallanService } from './generate-delivery-challan.service';

@Injectable()
export class CreateShipmentService {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly challans: GenerateDeliveryChallanService,
    private readonly outbox: OutboxPublisherService,
  ) {}

  async execute(event: OrderManagementOrderReadyToShipEvent) {
    const order = await OrderRecord.findOne({ where: { id: event.orderId } as any } as any);
    if (!order || (order as any).status === OrderLifecycleStatus.CANCELLED) return null;

    const existing = await this.shipments.findAggregateByOrderId(event.orderId);
    if (existing) throw new ShipmentAlreadyExistsForOrderError();

    const challanPath = await this.challans.execute(event.orderId);
    const shipment = await this.shipments.createAggregate(
      ShipmentAggregate.create({
        orderId: event.orderId,
        franchiseId: event.franchiseId,
        franchiseeId: event.franchiseeId,
        status: ShipmentStatus.PENDING,
        dcPdfPath: challanPath,
      }),
    );

    const props = shipment.toProps();
    const payload = new FulfillmentShipmentCreatedEvent(
      props.id!,
      props.orderId,
      props.franchiseId,
      props.franchiseeId,
    );

    await this.outbox.publish({
      eventName: DomainEvent.FULFILLMENT_SHIPMENT_CREATED,
      aggregateName: 'shipment',
      aggregateId: props.id!,
      payload: payload as any,
    });

    return shipment;
  }
}
