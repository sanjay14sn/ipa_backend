import { ErrorException } from "@shared/errors/error-exception";

export type StockAdjustmentProps = {
  id?: number;
  inventoryItemId: number;
  locationId: number;
  deltaQty: number;
  reason: string;
  unitCost: number | null;
  adjustedBy: number;
  createdAt?: Date;
  updatedAt?: Date;
};

export class StockAdjustmentAggregate {
  constructor(private readonly props: StockAdjustmentProps) {}

  static create(
    props: Omit<StockAdjustmentProps, "id" | "createdAt" | "updatedAt">,
  ) {
    if (!Number.isInteger(props.deltaQty)) {
      throw new ErrorException("BAD_REQUEST", "deltaQty must be an integer");
    }
    if (props.deltaQty === 0) {
      throw new ErrorException("BAD_REQUEST", "deltaQty must be non-zero");
    }
    if (!props.reason || props.reason.trim().length === 0) {
      throw new ErrorException("BAD_REQUEST", "reason is required");
    }
    if (props.reason.length > 500) {
      throw new ErrorException(
        "BAD_REQUEST",
        "reason must be 500 chars or fewer",
      );
    }
    if (props.unitCost !== null && props.unitCost < 0) {
      throw new ErrorException("BAD_REQUEST", "unitCost cannot be negative");
    }
    if (props.unitCost !== null && props.deltaQty < 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        "unitCost only applies to positive adjustments",
      );
    }
    return new StockAdjustmentAggregate(props);
  }

  static reconstitute(props: StockAdjustmentProps) {
    return new StockAdjustmentAggregate(props);
  }

  toProps(): StockAdjustmentProps {
    return { ...this.props };
  }
}
