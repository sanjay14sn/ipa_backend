import { Injectable } from '@nestjs/common';
import { TransactionService } from '@infra/database/transaction.service';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  FulfillmentShipmentCreatedEvent,
  OrderManagementOrderReadyToShipEvent,
} from '@shared/events/domain-events.classes';
import { OrderLifecycleStatus, ShipmentStatus } from '@shared/enums/domain.enums';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { OrderRepository } from '@order-management/infrastructure/repositories/order.repository';
import { ShipmentAggregate } from '../../domain/entities/shipment.aggregate';
import { ShipmentAlreadyExistsForOrderError } from '../../fulfillment.errors';
import { ShipmentRepository } from '../../infrastructure/repositories/shipment.repository';
import { GenerateDeliveryChallanService } from './generate-delivery-challan.service';

@Injectable()
export class CreateShipmentService {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly orders: OrderRepository,
    private readonly challans: GenerateDeliveryChallanService,
    private readonly outbox: OutboxPublisherService,
    private readonly transactions: TransactionService,
  ) {}

  async execute(event: OrderManagementOrderReadyToShipEvent) {
    const order = await this.orders.findById(event.orderId);
    if (!order || (order as any).status === OrderLifecycleStatus.CANCELLED) return null;

    const challanPath = await this.challans.execute(event.orderId);

    const shipment = await this.transactions.run(async (t) => {
      const existing = await this.shipments.findAggregateByOrderIdForUpdate(event.orderId, t);
      if (existing) throw new ShipmentAlreadyExistsForOrderError();
      return this.shipments.createAggregate(
        ShipmentAggregate.create({
          orderId: event.orderId,
          franchiseId: event.franchiseId,
          franchiseeId: event.franchiseeId,
          status: ShipmentStatus.PENDING,
          dcPdfPath: challanPath,
        }),
        { transaction: t },
      );
    });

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
