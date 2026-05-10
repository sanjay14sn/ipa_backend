import { Injectable } from '@nestjs/common';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { FulfillmentShipmentCancelledEvent } from '@shared/events/domain-events.classes';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { ShipmentNotFoundError } from '../../fulfillment.errors';
import { ShipmentRepository } from '../../infrastructure/repositories/shipment.repository';

@Injectable()
export class CancelShipmentService {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly outbox: OutboxPublisherService,
  ) {}

  async execute(shipmentId: number) {
    const shipment = await this.shipments.findAggregateById(shipmentId);
    if (!shipment) throw new ShipmentNotFoundError();
    const cancelled = await this.shipments.updateAggregate(shipment.cancel());
    const props = cancelled!.toProps();

    await this.outbox.publish({
      eventName: DomainEvent.FULFILLMENT_SHIPMENT_CANCELLED,
      aggregateName: 'shipment',
      aggregateId: props.id!,
      payload: new FulfillmentShipmentCancelledEvent(
        props.id!,
        props.orderId,
        props.franchiseId,
        props.franchiseeId,
      ) as any,
    });

    return cancelled;
  }
}
