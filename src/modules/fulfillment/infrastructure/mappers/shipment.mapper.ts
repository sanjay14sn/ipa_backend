import { ShipmentAggregate } from "../../domain/entities/shipment.aggregate";
import { ShipmentRecord } from "../persistence/shipment.model";

export class ShipmentMapper {
  static toDomain(record: ShipmentRecord) {
    return new ShipmentAggregate({
      id: record.id,
      orderId: record.orderId,
      franchiseId: record.franchiseId,
      franchiseeId: record.franchiseeId,
      status: record.status,
      dcPdfPath: record.dcPdfPath,
      trackingNumber: record.trackingNumber,
      carrier: record.carrier,
      notes: record.notes,
      verifiedBy: record.verifiedBy,
      verifiedAt: record.verifiedAt,
      shippedBy: record.shippedBy,
      shippedAt: record.shippedAt,
      deliveredAt: record.deliveredAt,
      cancelledAt: record.cancelledAt,
    });
  }

  static toPersistence(shipment: ShipmentAggregate) {
    return shipment.toProps();
  }
}
