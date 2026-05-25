import {
  SupplierItemTermEntity,
  SupplierItemTermProps,
} from "./supplier-item-term.entity";
import { ErrorException } from "@shared/errors/error-exception";

export type SupplierProps = {
  id?: number;
  code: string;
  name: string;
  contactPerson?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  gstin?: string | null;
  isActive: boolean;
  sourcingTerms: SupplierItemTermProps[];
};

export class SupplierAggregate {
  constructor(private readonly props: SupplierProps) {}

  static create(props: Omit<SupplierProps, "id">) {
    if (!props.code?.trim()) {
      throw new ErrorException("BAD_REQUEST", "Supplier code is required");
    }
    if (!props.name?.trim()) {
      throw new ErrorException("BAD_REQUEST", "Supplier name is required");
    }
    return new SupplierAggregate({
      ...props,
      sourcingTerms: (props.sourcingTerms ?? []).map((term) =>
        SupplierItemTermEntity.create({
          ...term,
          lastReceivedAt: term.lastReceivedAt ?? null,
        }).toProps(),
      ),
    });
  }

  withId(id: number) {
    return new SupplierAggregate({ ...this.props, id });
  }

  upsertItemTerm(
    input: Omit<SupplierItemTermProps, "id"> & { id?: number },
  ): SupplierAggregate {
    const nextTerm = input.id
      ? SupplierItemTermEntity.create({
          ...input,
          lastReceivedAt: input.lastReceivedAt ?? null,
        }).withId(input.id)
      : SupplierItemTermEntity.create({
          ...input,
          lastReceivedAt: input.lastReceivedAt ?? null,
        });

    const nextTerms = [...this.props.sourcingTerms];
    const existingIndex = nextTerms.findIndex(
      (term) =>
        (input.id != null && term.id === input.id) ||
        term.inventoryItemId === input.inventoryItemId,
    );

    if (existingIndex >= 0) {
      const current = new SupplierItemTermEntity(nextTerms[existingIndex]);
      nextTerms[existingIndex] = current
        .updateFromInput({
          supplierSku: input.supplierSku,
          isPreferred: input.isPreferred,
          currentUnitCost: input.currentUnitCost,
          leadTimeDays: input.leadTimeDays,
          moq: input.moq,
          casePack: input.casePack,
          lastReceivedAt:
            input.lastReceivedAt ?? current.toProps().lastReceivedAt,
        })
        .toProps();
    } else {
      nextTerms.push(nextTerm.toProps());
    }

    return new SupplierAggregate({
      ...this.props,
      sourcingTerms: nextTerms,
    });
  }

  applyReceiptFacts(
    lines: { inventoryItemId: number; unitCost: number }[],
    receivedAt: Date,
  ): SupplierAggregate {
    const nextTerms = this.props.sourcingTerms.map((term) => {
      const receiptLine = lines.find(
        (line) => line.inventoryItemId === term.inventoryItemId,
      );
      if (!receiptLine) {
        return { ...term };
      }

      return new SupplierItemTermEntity(term)
        .applyReceiptFacts(receiptLine.unitCost, receivedAt)
        .toProps();
    });

    return new SupplierAggregate({
      ...this.props,
      sourcingTerms: nextTerms,
    });
  }

  toProps(): SupplierProps {
    return {
      ...this.props,
      sourcingTerms: this.props.sourcingTerms.map((term) => ({ ...term })),
    };
  }
}
