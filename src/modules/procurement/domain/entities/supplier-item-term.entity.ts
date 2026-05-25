import { ErrorException } from "@shared/errors/error-exception";

export type SupplierItemTermProps = {
  id?: number;
  inventoryItemId: number;
  supplierSku?: string | null;
  isPreferred: boolean;
  currentUnitCost: number;
  leadTimeDays: number;
  moq: number;
  casePack: number;
  lastReceivedAt?: Date | null;
};

export class SupplierItemTermEntity {
  constructor(private readonly props: SupplierItemTermProps) {}

  static create(props: Omit<SupplierItemTermProps, "id">) {
    if (
      !Number.isInteger(props.inventoryItemId) ||
      props.inventoryItemId <= 0
    ) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Inventory item is required for supplier sourcing",
      );
    }

    return new SupplierItemTermEntity({
      ...props,
      supplierSku: props.supplierSku?.trim() || null,
      lastReceivedAt: props.lastReceivedAt ?? null,
    });
  }

  withId(id: number) {
    return new SupplierItemTermEntity({
      ...this.props,
      id,
    });
  }

  updateFromInput(
    input: Partial<Omit<SupplierItemTermProps, "id" | "inventoryItemId">>,
  ) {
    return new SupplierItemTermEntity({
      ...this.props,
      supplierSku:
        input.supplierSku !== undefined
          ? input.supplierSku?.trim() || null
          : (this.props.supplierSku ?? null),
      isPreferred: input.isPreferred ?? this.props.isPreferred,
      currentUnitCost: input.currentUnitCost ?? this.props.currentUnitCost,
      leadTimeDays: input.leadTimeDays ?? this.props.leadTimeDays,
      moq: input.moq ?? this.props.moq,
      casePack: input.casePack ?? this.props.casePack,
      lastReceivedAt:
        input.lastReceivedAt !== undefined
          ? (input.lastReceivedAt ?? null)
          : (this.props.lastReceivedAt ?? null),
    });
  }

  applyReceiptFacts(unitCost: number, receivedAt: Date) {
    return this.updateFromInput({
      currentUnitCost: unitCost,
      lastReceivedAt: receivedAt,
    });
  }

  toProps(): SupplierItemTermProps {
    return {
      ...this.props,
      supplierSku: this.props.supplierSku ?? null,
      lastReceivedAt: this.props.lastReceivedAt ?? null,
    };
  }
}
