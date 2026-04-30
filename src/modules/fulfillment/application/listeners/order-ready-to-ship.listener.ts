import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { OrderManagementOrderReadyToShipEvent } from '@shared/events/domain-events.classes';
import { CreateShipmentService } from '../services/create-shipment.service';

@Injectable()
export class OrderReadyToShipListener {
  constructor(private readonly createShipment: CreateShipmentService) {}

  @OnEvent(DomainEvent.ORDER_MANAGEMENT_ORDER_READY_TO_SHIP, { async: true })
  async handle(event: OrderManagementOrderReadyToShipEvent) {
    await this.createShipment.execute(event);
  }
}
