import { ErrorException } from "@shared/errors/error-exception";
import { StockAdjustmentReasonType } from "@shared/enums/domain.enums";
import { InvalidStockAdjustmentError } from "../../inventory-management.errors";

/** Human labels — used to compose the self-contained movement-ledger note. */
export const STOCK_ADJUSTMENT_REASON_LABELS: Record<
  StockAdjustmentReasonType,
  string
> = {
  [StockAdjustmentReasonType.CYCLE_COUNT_CORRECTION]: "Cycle count correction",
  [StockAdjustmentReasonType.DATA_ENTRY_CORRECTION]: "Data entry correction",
  [StockAdjustmentReasonType.OPENING_STOCK]: "Opening stock",
  [StockAdjustmentReasonType.PURCHASE_WITHOUT_PO]: "Purchase without PO",
  [StockAdjustmentReasonType.RETURN_FROM_FRANCHISEE]: "Return from franchisee",
  [StockAdjustmentReasonType.DAMAGED]: "Damaged",
  [StockAdjustmentReasonType.EXPIRED_OR_OBSOLETE]: "Expired / obsolete",
  [StockAdjustmentReasonType.LOST_OR_STOLEN]: "Lost / stolen",
  [StockAdjustmentReasonType.RETURN_TO_SUPPLIER]: "Return to supplier",
  [StockAdjustmentReasonType.INTERNAL_USE]: "Internal use",
  [StockAdjustmentReasonType.SAMPLE_OR_DEMO]: "Sample / demo",
  [StockAdjustmentReasonType.OTHER]: "Other",
};

/** Reason types that can only ADD stock. */
const POSITIVE_ONLY: ReadonlySet<StockAdjustmentReasonType> = new Set([
  StockAdjustmentReasonType.OPENING_STOCK,
  StockAdjustmentReasonType.PURCHASE_WITHOUT_PO,
  StockAdjustmentReasonType.RETURN_FROM_FRANCHISEE,
]);

/** Reason types that can only REMOVE stock. */
const NEGATIVE_ONLY: ReadonlySet<StockAdjustmentReasonType> = new Set([
  StockAdjustmentReasonType.DAMAGED,
  StockAdjustmentReasonType.EXPIRED_OR_OBSOLETE,
  StockAdjustmentReasonType.LOST_OR_STOLEN,
  StockAdjustmentReasonType.RETURN_TO_SUPPLIER,
  StockAdjustmentReasonType.INTERNAL_USE,
  StockAdjustmentReasonType.SAMPLE_OR_DEMO,
]);

export type StockAdjustmentProps = {
  id?: number;
  inventoryItemId: number;
  locationId: number;
  deltaQty: number;
  reasonType: StockAdjustmentReasonType;
  /** Optional details; required when reasonType is OTHER. */
  reason: string | null;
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
    if (
      !Object.values(StockAdjustmentReasonType).includes(props.reasonType)
    ) {
      throw new InvalidStockAdjustmentError("Unknown adjustment reason type");
    }
    if (POSITIVE_ONLY.has(props.reasonType) && props.deltaQty < 0) {
      throw new InvalidStockAdjustmentError(
        `${STOCK_ADJUSTMENT_REASON_LABELS[props.reasonType]} can only add stock`,
      );
    }
    if (NEGATIVE_ONLY.has(props.reasonType) && props.deltaQty > 0) {
      throw new InvalidStockAdjustmentError(
        `${STOCK_ADJUSTMENT_REASON_LABELS[props.reasonType]} can only remove stock`,
      );
    }
    if (
      props.reasonType === StockAdjustmentReasonType.OTHER &&
      (!props.reason || props.reason.trim().length === 0)
    ) {
      throw new InvalidStockAdjustmentError(
        'Details are required when the reason is "Other"',
      );
    }
    if (props.reason !== null && props.reason.length > 500) {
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
