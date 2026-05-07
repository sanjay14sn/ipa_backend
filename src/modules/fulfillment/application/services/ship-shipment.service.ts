import { Injectable } from '@nestjs/common';
import { ShipmentNotFoundError } from '../../fulfillment.errors';
import { ShipmentRepository } from '../../infrastructure/repositories/shipment.repository';

@Injectable()
export class ShipShipmentService {
  constructor(private readonly shipments: ShipmentRepository) {}

  async execute(
    shipmentId: number,
    shippedBy: string,
    trackingNumber?: string,
    carrier?: string,
  ) {
    const shipment = await this.shipments.findAggregateById(shipmentId);
    if (!shipment) throw new ShipmentNotFoundError();
    return this.shipments.updateAggregate(
      shipment.ship(shippedBy, trackingNumber, carrier),
    );
  }
}
