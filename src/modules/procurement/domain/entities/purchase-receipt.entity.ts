import { ErrorException } from "@shared/errors/error-exception";

export type PurchaseReceiptLineProps = {
  id?: number;
  inventoryItemId: number;
  receivedQty: number;
  rejectedQty: number;
  unitCost: number;
};

export type PurchaseReceiptProps = {
  id?: number;
  purchaseOrderId: number;
  supplierId: number;
  receivedBy: number;
  lines: PurchaseReceiptLineProps[];
  createdAt?: Date | null;
};

export class PurchaseReceiptEntity {
  constructor(private readonly props: PurchaseReceiptProps) {}

  static create(props: Omit<PurchaseReceiptProps, "id" | "createdAt">) {
    if (
      !Number.isInteger(props.purchaseOrderId) ||
      props.purchaseOrderId <= 0
    ) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Purchase order is required for receipt posting",
      );
    }

    return new PurchaseReceiptEntity({
      ...props,
      lines: props.lines.map((line) => ({
        ...line,
        rejectedQty: line.rejectedQty ?? 0,
        unitCost: line.unitCost ?? 0,
      })),
      createdAt: null,
    });
  }

  withId(id: number, createdAt?: Date | null) {
    return new PurchaseReceiptEntity({
      ...this.props,
      id,
      createdAt: createdAt ?? this.props.createdAt ?? null,
    });
  }

  toProps(): PurchaseReceiptProps {
    return {
      ...this.props,
      createdAt: this.props.createdAt ?? null,
      lines: this.props.lines.map((line) => ({ ...line })),
    };
  }
}
