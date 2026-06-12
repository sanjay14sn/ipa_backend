import { InvalidReceivablePlanStateError } from "../../receivables.errors";
import {
  ReceivableItemKind,
  ReceivableItemStatus,
} from "../value-objects/receivable-standing.value-object";

export interface ReceivableItemProps {
  id: number;
  planId: number;
  kind: ReceivableItemKind;
  sequenceNumber: number | null;
  label: string;
  /**
   * @deprecated Mirror of `principalAmount` retained for one release while
   * readers migrate. Equal to `principalAmount`.
   */
  amount: number;
  /** Pre-GST principal of this EMI / down payment. */
  principalAmount: number;
  /** GST surcharge added when the parent agreement is GST-exclusive (else 0). */
  gstAmount: number;
  /** Actual amount the franchisee will be charged via Razorpay. */
  payableAmount: number;
  /** TRUE when the parent agreement's franchise fee already includes GST. */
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

  markPaid(paymentId: number, paidAt: Date) {
    if (this.props.paidAt) {
      return this;
    }
    return new ReceivableItemEntity({
      ...this.props,
      status: "paid",
      paymentId,
      paidAt,
    });
  }

  markDue() {
    if (this.props.paidAt) return this;
    if (this.props.status === "due") return this;
    return new ReceivableItemEntity({
      ...this.props,
      status: "due",
    });
  }

  markOverdue() {
    if (this.props.paidAt) return this;
    if (this.props.status === "overdue") return this;
    return new ReceivableItemEntity({
      ...this.props,
      status: "overdue",
    });
  }

  markScheduled() {
    if (this.props.paidAt) return this;
    if (this.props.status === "scheduled") return this;
    return new ReceivableItemEntity({
      ...this.props,
      status: "scheduled",
    });
  }

  markWaived(input: { waivedBy: number; waivedAt: Date; waiveReason: string | null }) {
    if (this.props.paidAt || this.props.status === "waived") return this;
    return new ReceivableItemEntity({
      ...this.props,
      status: "waived",
      waivedBy: input.waivedBy,
      waivedAt: input.waivedAt,
      waiveReason: input.waiveReason,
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
    if (this.props.paidAt || this.props.status === "paid") {
      throw new InvalidReceivablePlanStateError(
        "Cannot reschedule a paid receivable item",
      );
    }
    if (this.props.status === "waived") {
      throw new InvalidReceivablePlanStateError(
        "Cannot reschedule a waived receivable item",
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
