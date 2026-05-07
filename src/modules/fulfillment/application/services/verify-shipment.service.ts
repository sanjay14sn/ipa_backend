import { Injectable } from '@nestjs/common';
import { ShipmentStatus } from '@shared/enums/domain.enums';
import { OrderRecord } from '@order-management/infrastructure/persistence/order.model';
import { ShipmentAggregate } from '../../domain/entities/shipment.aggregate';
import {
  OrderNotFoundError,
  ShipmentAlreadyExistsForOrderError,
} from '../../fulfillment.errors';
import { ShipmentRepository } from '../../infrastructure/repositories/shipment.repository';
import { GenerateDeliveryChallanService } from './generate-delivery-challan.service';

@Injectable()
export class VerifyShipmentService {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly challans: GenerateDeliveryChallanService,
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

    const shipment = ShipmentAggregate.create({
      orderId,
      franchiseId: order.franchiseId,
      franchiseeId: order.franchiseeId,
      status: ShipmentStatus.PENDING,
      dcPdfPath,
      trackingNumber,
      carrier,
      notes,
    });

    return this.shipments.createAggregate(shipment.verify(verifiedBy));
  }
}
