import {
  StockMovementBucket,
  StockMovementReason,
} from "@shared/enums/domain.enums";
import { InvalidStockMovementError } from "../../inventory-management.errors";

export type StockMovementProps = {
  id?: number;
  inventoryItemId: number;
  locationId: number;
  movementType: StockMovementReason;
  bucket: StockMovementBucket;
  deltaQty: number;
  onHandAfter: number | null;
  orderId: number | null;
  shipmentId: number | null;
  purchaseReceiptId: number | null;
  stockAdjustmentId: number | null;
  actorAdminId: number | null;
  note: string | null;
  backfilled: boolean;
  occurredAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
};

export class StockMovementAggregate {
  constructor(private readonly props: StockMovementProps) {}

  static create(
    props: Omit<StockMovementProps, "id" | "createdAt" | "updatedAt">,
  ) {
    if (!Number.isInteger(props.deltaQty)) {
      throw new InvalidStockMovementError("deltaQty must be an integer");
    }
    if (props.deltaQty === 0) {
      throw new InvalidStockMovementError("deltaQty must be non-zero");
    }
    if (props.note !== null && props.note.length > 500) {
      throw new InvalidStockMovementError("note must be 500 chars or fewer");
    }
    if (
      props.bucket !== StockMovementBucket.ON_HAND &&
      props.onHandAfter !== null
    ) {
      throw new InvalidStockMovementError(
        "onHandAfter only applies to ON_HAND movements",
      );
    }
    return new StockMovementAggregate(props);
  }

  static reconstitute(props: StockMovementProps) {
    return new StockMovementAggregate(props);
  }

  toProps(): StockMovementProps {
    return { ...this.props };
  }
}
