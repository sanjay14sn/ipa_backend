import { ErrorException } from "@shared/errors/error-exception";
import { PurchaseOrderStatus } from "@shared/enums/domain.enums";
import {
  PurchaseReceiptEntity,
  PurchaseReceiptLineProps,
} from "./purchase-receipt.entity";
import { PurchaseOrderValidator } from "../validators/purchase-order.validator";

export type PurchaseOrderLineProps = {
  inventoryItemId: number;
  orderedQty: number;
  receivedQty: number;
  unitCost: number;
};

export type PurchaseOrderProps = {
  id?: number;
  supplierId: number;
  referenceNo?: string | null;
  status: PurchaseOrderStatus;
  totalCost: number;
  expectedDeliveryAt?: string | null;
  notes?: string | null;
  createdBy?: number | null;
  /** Destination warehouse (inventory_locations id). Defaults to 1 (central). */
  locationId: number;
  lines: PurchaseOrderLineProps[];
};

export class PurchaseOrderAggregate {
  constructor(private readonly props: PurchaseOrderProps) {}

  static create(props: Omit<PurchaseOrderProps, "id">) {
    PurchaseOrderValidator.assertLines(props.lines.length);
    return new PurchaseOrderAggregate(props);
  }

  withId(id: number) {
    return new PurchaseOrderAggregate({ ...this.props, id });
  }

  /** DRAFT → CONFIRMED. The only path that makes a replenishment draft receivable. */
  confirm() {
    if (this.props.status !== PurchaseOrderStatus.DRAFT) {
      throw new ErrorException(
        "INVALID_STATE",
        "Only draft purchase orders can be confirmed",
      );
    }
    return new PurchaseOrderAggregate({
      ...this.props,
      status: PurchaseOrderStatus.CONFIRMED,
      lines: this.props.lines.map((line) => ({ ...line })),
    });
  }

  /**
   * DRAFT | CONFIRMED → CANCELLED. Orders with booked goods cannot be
   * cancelled — reversal of received stock is a stock adjustment, not a
   * purchase-order transition.
   */
  cancel() {
    if (this.props.status === PurchaseOrderStatus.CANCELLED) {
      throw new ErrorException(
        "INVALID_STATE",
        "Purchase order is already cancelled",
      );
    }
    if (
      this.props.status === PurchaseOrderStatus.PARTIALLY_RECEIVED ||
      this.props.status === PurchaseOrderStatus.RECEIVED
    ) {
      throw new ErrorException(
        "INVALID_STATE",
        "Purchase orders with received goods cannot be cancelled — post a stock adjustment instead",
      );
    }
    return new PurchaseOrderAggregate({
      ...this.props,
      status: PurchaseOrderStatus.CANCELLED,
      lines: this.props.lines.map((line) => ({ ...line })),
    });
  }

  assertCanAcceptReceipt() {
    if (this.props.status === PurchaseOrderStatus.DRAFT) {
      throw new ErrorException(
        "INVALID_STATE",
        "Only confirmed purchase orders can accept receipts",
      );
    }

    if (this.props.status === PurchaseOrderStatus.CANCELLED) {
      throw new ErrorException(
        "INVALID_STATE",
        "Cancelled purchase orders cannot accept receipts",
      );
    }

    if (this.props.status === PurchaseOrderStatus.RECEIVED) {
      throw new ErrorException(
        "INVALID_STATE",
        "Fully received purchase orders cannot accept more receipts",
      );
    }
  }

  postReceipt(
    receivedBy: number,
    lines: PurchaseReceiptLineProps[],
  ): {
    updatedOrder: PurchaseOrderAggregate;
    receipt: PurchaseReceiptEntity;
  } {
    this.assertCanAcceptReceipt();

    const receipt = PurchaseReceiptEntity.create({
      purchaseOrderId: this.props.id ?? 0,
      supplierId: this.props.supplierId,
      receivedBy,
      lines,
    });

    return {
      updatedOrder: this.markReceived(
        lines.map((line) => ({
          inventoryItemId: line.inventoryItemId,
          receivedQty: line.receivedQty,
        })),
      ),
      receipt,
    };
  }

  markReceived(
    receivedLines: { inventoryItemId: number; receivedQty: number }[],
  ) {
    const hasPositiveReceipt = receivedLines.some(
      (line) => line.receivedQty > 0,
    );
    if (!hasPositiveReceipt) {
      return new PurchaseOrderAggregate({
        ...this.props,
        lines: this.props.lines.map((line) => ({ ...line })),
      });
    }

    const nextLines = this.props.lines.map((line) => {
      const received = receivedLines.find(
        (item) => item.inventoryItemId === line.inventoryItemId,
      );
      if (!received) return line;
      const newReceivedQty = line.receivedQty + received.receivedQty;
      if (newReceivedQty > line.orderedQty) {
        throw new ErrorException(
          "INVALID_OPERATION",
          `Cannot receive ${received.receivedQty} units: would exceed ordered quantity of ${line.orderedQty}`,
        );
      }
      return {
        ...line,
        receivedQty: newReceivedQty,
      };
    });
    const isComplete = nextLines.every(
      (line) => line.receivedQty >= line.orderedQty,
    );
    return new PurchaseOrderAggregate({
      ...this.props,
      lines: nextLines,
      status: isComplete
        ? PurchaseOrderStatus.RECEIVED
        : PurchaseOrderStatus.PARTIALLY_RECEIVED,
    });
  }

  toProps(): PurchaseOrderProps {
    return {
      ...this.props,
      lines: this.props.lines.map((line) => ({ ...line })),
    };
  }
}
