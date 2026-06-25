import { PurchaseOrderAggregate } from "../../domain/entities/purchase-order.aggregate";
import { PurchaseOrder } from "../persistence/purchase-order.model";

export class PurchaseOrderMapper {
  static toDomain(model: PurchaseOrder, lines = []) {
    return new PurchaseOrderAggregate({
      id: model.id,
      supplierId: model.supplierId,
      referenceNo: model.referenceNo,
      status: model.status,
      totalCost: Number(model.totalCost ?? 0),
      expectedDeliveryAt: model.expectedDeliveryAt,
      notes: model.notes,
      createdBy: model.createdBy,
      locationId: model.locationId ?? 1,
      lines,
    });
  }

  static toPersistence(order: PurchaseOrderAggregate) {
    const { lines: _lines, ...props } = order.toProps();
    return props;
  }
}
