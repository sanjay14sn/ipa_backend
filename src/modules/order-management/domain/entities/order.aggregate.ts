import {
  OrderAllocationStatus,
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
  OrderType,
} from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";

export type OrderLineCategory = "ROYALTY" | "MATERIAL" | "KIT" | "FEE";

export type OrderLineProps = {
  id?: number;
  inventoryItemId: number;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  /** Pre-GST unit price; legacy rows fall back to `unitPrice`. */
  unitNetPrice?: number | null;
  /** GST on a single unit (0 for KIT and FEE lines). */
  unitGstAmount?: number;
  /** GST on the whole line — typically `unitGstAmount * quantity`. */
  lineGstAmount?: number;
  /** Category tag — drives whether GST applies on this line. */
  lineCategory?: OrderLineCategory | null;
  studentId?: number | null;
  instructorId?: number | null;
  reservedQty: number;
  backorderedQty: number;
  fulfilledQty: number;
};

export type OrderProps = {
  id?: number;
  referenceId: string;
  franchiseId: string;
  franchiseeId: number;
  /** Program this order is scoped to. Optional for legacy rows / dispatch flows where no program can be derived. */
  programId?: number | null;
  orderType: OrderType;
  paymentStatus: OrderPaymentStatus;
  status: OrderLifecycleStatus;
  allocationStatus: OrderAllocationStatus;
  fulfillmentStatus: OrderFulfillmentStatus;
  totalAmount: number;
  /** Pre-GST subtotal (totalAmount − gstAmount). */
  subtotalAmount?: number;
  /** GST contribution to totalAmount. Zero when all components are GST-inclusive. */
  gstAmount?: number;
  /** TRUE when the order total has no separate GST surcharge. */
  isGstInclusive?: boolean;
  notes?: string | null;
  /** Unified material invoice snapshot (`previewUnified` payload) for row invoice UI. */
  invoicePreview?: Record<string, unknown> | null;
  createdBy: number;
  /** Warehouse the stock was allocated at (inventory_locations id); null until resolved / for legacy rows. */
  allocationLocationId?: number | null;
  paidAt?: Date | null;
  readyToShipAt?: Date | null;
  backorderedAt?: Date | null;
  cancelledAt?: Date | null;
  lines: OrderLineProps[];
};

export class OrderAggregate {
  constructor(private readonly props: OrderProps) {}

  static create(props: Omit<OrderProps, "id">) {
    if (!props.referenceId?.trim()) {
      throw new ErrorException("BAD_REQUEST", "Order referenceId is required");
    }
    if (!props.lines.length) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Order must have at least one line",
      );
    }
    return new OrderAggregate(props);
  }

  /** Certificate / ID-card dispatch orders: no `order_items` lines; payload lives in `dispatch_order_items`. */
  static createDispatch(props: Omit<OrderProps, "id" | "lines">) {
    if (!props.referenceId?.trim()) {
      throw new ErrorException("BAD_REQUEST", "Order referenceId is required");
    }
    return new OrderAggregate({ ...props, lines: [] });
  }

  withId(id: number) {
    return new OrderAggregate({ ...this.props, id });
  }

  markPaid() {
    if (this.props.paymentStatus === OrderPaymentStatus.PAID) {
      throw new ErrorException("BAD_REQUEST", "Order is already paid");
    }
    return new OrderAggregate({
      ...this.props,
      paymentStatus: OrderPaymentStatus.PAID,
      paidAt: new Date(),
      allocationStatus: OrderAllocationStatus.PENDING_ALLOCATION,
      fulfillmentStatus: OrderFulfillmentStatus.PENDING_ALLOCATION,
    });
  }

  /**
   * Refund completed for this order's payment: PAID → REFUNDED. Idempotent on
   * replay (already REFUNDED returns the same instance); any other payment
   * status means the refund event contradicts the order's books.
   */
  markRefunded() {
    if (this.props.paymentStatus === OrderPaymentStatus.REFUNDED) {
      return this;
    }
    if (this.props.paymentStatus !== OrderPaymentStatus.PAID) {
      throw new ErrorException(
        "INVALID_STATE",
        "Only paid orders can be marked refunded",
      );
    }
    return new OrderAggregate({
      ...this.props,
      paymentStatus: OrderPaymentStatus.REFUNDED,
    });
  }

  markCancelled() {
    if (this.props.status === OrderLifecycleStatus.CANCELLED) {
      throw new ErrorException("BAD_REQUEST", "Order is already cancelled");
    }
    return new OrderAggregate({
      ...this.props,
      status: OrderLifecycleStatus.CANCELLED,
      allocationStatus: OrderAllocationStatus.RELEASED,
      fulfillmentStatus: OrderFulfillmentStatus.CANCELLED,
      cancelledAt: new Date(),
    });
  }

  applyAllocation(
    lines: {
      orderItemId: number;
      reservedQty: number;
      backorderedQty: number;
    }[],
  ) {
    const nextLines = this.props.lines.map((line) => {
      const update = lines.find(
        (candidate) => Number(candidate.orderItemId) === Number(line.id),
      );
      if (!update) return line;
      return {
        ...line,
        reservedQty: update.reservedQty,
        backorderedQty: update.backorderedQty,
      };
    });

    const ready = nextLines.every((line) => line.backorderedQty === 0);
    return new OrderAggregate({
      ...this.props,
      lines: nextLines,
      allocationStatus: ready
        ? OrderAllocationStatus.ALLOCATED
        : OrderAllocationStatus.BACKORDERED,
      fulfillmentStatus: ready
        ? OrderFulfillmentStatus.READY_TO_SHIP
        : OrderFulfillmentStatus.BACKORDERED,
      readyToShipAt: ready ? new Date() : null,
      backorderedAt: ready ? null : new Date(),
    });
  }

  applyCancellationRelease(
    lines: {
      orderItemId: number;
      reservedQty: number;
      backorderedQty: number;
    }[],
  ) {
    const nextLines = this.props.lines.map((line) => {
      const update = lines.find(
        (candidate) => Number(candidate.orderItemId) === Number(line.id),
      );
      if (!update) return line;
      return {
        ...line,
        reservedQty: update.reservedQty,
        backorderedQty: update.backorderedQty,
      };
    });

    return new OrderAggregate({
      ...this.props,
      lines: nextLines,
      allocationStatus: OrderAllocationStatus.RELEASED,
      fulfillmentStatus: OrderFulfillmentStatus.CANCELLED,
      readyToShipAt: null,
      backorderedAt: null,
    });
  }

  toProps(): OrderProps {
    return {
      ...this.props,
      lines: this.props.lines.map((line) => ({ ...line })),
    };
  }
}
