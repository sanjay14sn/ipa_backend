import {
  StockMovementBucket,
  StockMovementReason,
} from "@shared/enums/domain.enums";
import { StockMovementAggregate } from "../../domain/entities/stock-movement.aggregate";
import { StockMovement } from "../persistence/stock-movement.model";

export class StockMovementMapper {
  static toDomain(model: StockMovement) {
    return StockMovementAggregate.reconstitute({
      id: model.id,
      inventoryItemId: model.inventoryItemId,
      locationId: model.locationId,
      movementType: model.movementType as StockMovementReason,
      bucket: model.bucket as StockMovementBucket,
      deltaQty: model.deltaQty,
      onHandAfter: model.onHandAfter,
      orderId: model.orderId,
      shipmentId: model.shipmentId,
      purchaseReceiptId: model.purchaseReceiptId,
      stockAdjustmentId: model.stockAdjustmentId,
      actorAdminId: model.actorAdminId,
      note: model.note,
      backfilled: model.backfilled,
      occurredAt: model.occurredAt,
      createdAt: (model as any).createdAt,
      updatedAt: (model as any).updatedAt,
    });
  }

  static toPersistence(movement: StockMovementAggregate) {
    const props = movement.toProps();
    return {
      id: props.id,
      inventoryItemId: props.inventoryItemId,
      locationId: props.locationId,
      movementType: props.movementType,
      bucket: props.bucket,
      deltaQty: props.deltaQty,
      onHandAfter: props.onHandAfter,
      orderId: props.orderId,
      shipmentId: props.shipmentId,
      purchaseReceiptId: props.purchaseReceiptId,
      stockAdjustmentId: props.stockAdjustmentId,
      actorAdminId: props.actorAdminId,
      note: props.note,
      backfilled: props.backfilled,
      occurredAt: props.occurredAt,
    };
  }
}
