import { InvalidReceivablePlanStateError } from "../../receivables.errors";
import {
  ReceivableItemKind,
  ReceivableItemStatus,
  SETTLED_ITEM_STATUSES,
  TERMINAL_ITEM_STATUSES,
} from "../value-objects/receivable-standing.value-object";

export interface ReceivableItemMetadata {
  /** training-fee items: the covered CI level range (display orders). */
  levelFrom?: number;
  levelTo?: number;
  /** Snapshot of the covered training levels at plan creation. */
  trainingLevelIds?: {
    id: number;
    name: string;
    code: string;
    displayOrder: number;
  }[];
  /** Carried items: provenance from the superseded predecessor plan. */
  carriedFromItemId?: number;
  carriedFromAgreementId?: number;
  [key: string]: unknown;
}

export interface ReceivableItemProps {
  id: number;
  planId: number;
  kind: ReceivableItemKind;
  sequenceNumber: number | null;
  label: string;
  /** Pre-GST principal of this item. */
  principalAmount: number;
  /** GST surcharge added when the parent agreement is GST-exclusive (else 0). */
  gstAmount: number;
  /** Actual amount charged via Razorpay. */
  payableAmount: number;
  /** TRUE when the parent agreement's fee already includes GST. */
  isGstInclusive: boolean;
  status: ReceivableItemStatus;
  dueAt: Date | null;
  paidAt: Date | null;
  paymentId: number | null;
  isInitialPayable: boolean;
  sortOrder: number;
  waivedAt: Date | null;
  waivedBy: number | null;
  waiveReason: string | null;
  metadata: ReceivableItemMetadata | null;
}

export class ReceivableItemEntity {
  private constructor(private readonly props: ReceivableItemProps) {}

  static reconstitute(props: ReceivableItemProps) {
    return new ReceivableItemEntity(props);
  }

  get id() {
    return this.props.id;
  }

  get dueAt() {
    return this.props.dueAt;
  }

  get paidAt() {
    return this.props.paidAt;
  }

  get status() {
    return this.props.status;
  }

  get isInitialPayable() {
    return this.props.isInitialPayable;
  }

  get kind() {
    return this.props.kind;
  }

  get sequenceNumber() {
    return this.props.sequenceNumber;
  }

  get sortOrder() {
    return this.props.sortOrder;
  }

  get metadata() {
    return this.props.metadata;
  }

  /** paid or waived — the money question is answered. */
  get isSettled() {
    return SETTLED_ITEM_STATUSES.includes(this.props.status);
  }

  /** paid, waived or cancelled — nothing further can happen. */
  get isTerminal() {
    return TERMINAL_ITEM_STATUSES.includes(this.props.status);
  }

  markPaid(paymentId: number, paidAt: Date) {
    if (this.props.paidAt) {
      return this;
    }
    if (this.isTerminal) {
      throw new InvalidReceivablePlanStateError(
        `Cannot pay a ${this.props.status} receivable item`,
      );
    }
    return new ReceivableItemEntity({
      ...this.props,
      status: "paid",
      paymentId,
      paidAt,
    });
  }

  markDue() {
    if (this.isTerminal) return this;
    if (this.props.status === "due") return this;
    return new ReceivableItemEntity({
      ...this.props,
      status: "due",
    });
  }

  markOverdue() {
    if (this.isTerminal) return this;
    if (this.props.status === "overdue") return this;
    return new ReceivableItemEntity({
      ...this.props,
      status: "overdue",
    });
  }

  markScheduled() {
    if (this.isTerminal) return this;
    if (this.props.status === "scheduled") return this;
    return new ReceivableItemEntity({
      ...this.props,
      status: "scheduled",
    });
  }

  markWaived(input: {
    waivedBy: number | null;
    waivedAt: Date;
    waiveReason: string | null;
  }) {
    if (this.isTerminal) return this;
    return new ReceivableItemEntity({
      ...this.props,
      status: "waived",
      waivedBy: input.waivedBy,
      waivedAt: input.waivedAt,
      waiveReason: input.waiveReason,
    });
  }

  /** Supersession/void resolution: the item's life ends without settlement. */
  markCancelled() {
    if (this.isTerminal) {
      throw new InvalidReceivablePlanStateError(
        `Cannot cancel a ${this.props.status} receivable item`,
      );
    }
    return new ReceivableItemEntity({
      ...this.props,
      status: "cancelled",
    });
  }

  scheduleDueAt(dueAt: Date) {
    if (this.props.paidAt) {
      throw new InvalidReceivablePlanStateError(
        "Cannot reschedule an already paid receivable item",
      );
    }
    return new ReceivableItemEntity({
      ...this.props,
      dueAt,
    });
  }

  rescheduleDueAt(dueAt: Date) {
    if (this.isTerminal) {
      throw new InvalidReceivablePlanStateError(
        `Cannot reschedule a ${this.props.status} receivable item`,
      );
    }
    return new ReceivableItemEntity({ ...this.props, dueAt });
  }

  withPlanId(planId: number) {
    return new ReceivableItemEntity({
      ...this.props,
      planId,
    });
  }

  withId(id: number) {
    return new ReceivableItemEntity({
      ...this.props,
      id,
    });
  }

  toProps(): ReceivableItemProps {
    return { ...this.props };
  }
}
