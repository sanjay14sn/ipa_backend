import { StockAdjustmentReasonType } from "@shared/enums/domain.enums";
import { StockAdjustmentAggregate } from "../../domain/entities/stock-adjustment.aggregate";
import { StockAdjustment } from "../persistence/stock-adjustment.model";

export class StockAdjustmentMapper {
  static toDomain(model: StockAdjustment) {
    return StockAdjustmentAggregate.reconstitute({
      id: model.id,
      inventoryItemId: model.inventoryItemId,
      locationId: model.locationId,
      deltaQty: model.deltaQty,
      reasonType: model.reasonType as StockAdjustmentReasonType,
      reason: model.reason,
      unitCost: model.unitCost === null ? null : Number(model.unitCost),
      adjustedBy: model.adjustedBy,
      createdAt: (model as any).createdAt,
      updatedAt: (model as any).updatedAt,
    });
  }

  static toPersistence(adjustment: StockAdjustmentAggregate) {
    const props = adjustment.toProps();
    return {
      id: props.id,
      inventoryItemId: props.inventoryItemId,
      locationId: props.locationId,
      deltaQty: props.deltaQty,
      reasonType: props.reasonType,
      reason: props.reason,
      unitCost: props.unitCost,
      adjustedBy: props.adjustedBy,
    };
  }
}
