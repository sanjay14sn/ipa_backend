import { Injectable } from '@nestjs/common';
import { ShipmentNotFoundError } from '../../fulfillment.errors';
import { ShipmentRepository } from '../../infrastructure/repositories/shipment.repository';

@Injectable()
export class CancelShipmentService {
  constructor(private readonly shipments: ShipmentRepository) {}

  async execute(shipmentId: number) {
    const shipment = await this.shipments.findAggregateById(shipmentId);
    if (!shipment) throw new ShipmentNotFoundError();
    return this.shipments.updateAggregate(shipment.cancel());
  }
}
