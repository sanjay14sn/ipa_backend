import {
  addRecurringCycleMonths,
  calendarDayDiffInTimeZone,
  computeFirstRecurringDueDate,
} from "../value-objects/receivable-cycle-policy.value-object";
import {
  RECEIVABLE_SOURCE_TYPE,
  ReceivableStanding,
} from "../value-objects/receivable-standing.value-object";
import {
  InvalidReceivablePlanStateError,
  ReceivableItemNotFoundError,
} from "../../receivables.errors";
import {
  ReceivableItemEntity,
  ReceivableItemProps,
} from "./receivable-item.entity";
import { applyGstToFranchiseFee } from "@billing/application/services/gst.util";

export interface ReceivablePlanProps {
  id: number;
  templateId: number | null;
  sourceType: string;
  sourceId: string;
  franchiseId: string;
  franchiseeId: number;
  agreementId: number;
  standing: ReceivableStanding;
  initialPayableItemId: number | null;
  cycleDay: number;
  shortMonthThresholdDays: number;
  anchorPaidAt: Date | null;
  holdReason: string | null;
  completedAt: Date | null;
  items: ReceivableItemProps[];
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

function toPaise(amount: number) {
  return Math.round(Number(amount) * 100);
}

function fromPaise(amount: number) {
  return Number((amount / 100).toFixed(2));
}

function splitAmountIntoParts(amount: number, parts: number) {
  const totalPaise = toPaise(amount);
  const base = Math.floor(totalPaise / parts);
  const remainder = totalPaise % parts;
  return Array.from({ length: parts }, (_, index) =>
    fromPaise(base + (index < remainder ? 1 : 0)),
  );
}

export class ReceivablePlanAggregate {
  private constructor(private readonly props: ReceivablePlanProps) {}

  static createFromTemplate(input: {
    templateId: number;
    sourceId: string;
    agreementId: number;
    franchiseId: string;
    franchiseeId: number;
    franchiseFeePrincipal: number;
    downPaymentAmount: number | null;
    installmentMonths: number;
    cycleDay: number;
    shortMonthThresholdDays: number;
    /**
     * Mirror of `Agreement.gstFranchiseFee`. When `false` or `null`, each item
     * carries an 18% GST surcharge so the Razorpay charge matches `payableAmount`.
     * `true` → inclusive (no surcharge). See applyGstToFranchiseFee.
     */
    gstInclusive: boolean | null;
  }) {
    const items: ReceivableItemProps[] = [];
    const downPaymentAmount =
      input.downPaymentAmount != null && Number(input.downPaymentAmount) > 0
        ? Number(input.downPaymentAmount)
        : null;

    const buildItem = (
      base: Omit<
        ReceivableItemProps,
        | "principalAmount"
        | "gstAmount"
        | "payableAmount"
        | "isGstInclusive"
        | "waivedAt"
        | "waivedBy"
        | "waiveReason"
      >,
    ): ReceivableItemProps => {
      const breakdown = applyGstToFranchiseFee(base.amount, input.gstInclusive);
      return {
        ...base,
        principalAmount: breakdown.base,
        gstAmount: breakdown.gst,
        payableAmount: breakdown.payable,
        isGstInclusive: breakdown.inclusive,
        waivedAt: null,
        waivedBy: null,
        waiveReason: null,
      };
    };

    if (downPaymentAmount != null) {
      items.push(
        buildItem({
          id: 0,
          planId: 0,
          kind: "down-payment",
          sequenceNumber: null,
          label: "Down payment",
          amount: Number(downPaymentAmount),
          status: "due",
          dueAt: null,
          paidAt: null,
          paymentId: null,
          isInitialPayable: true,
          sortOrder: 0,
        }),
      );

      const amounts = splitAmountIntoParts(
        Number(input.franchiseFeePrincipal) - Number(downPaymentAmount),
        input.installmentMonths,
      );
      amounts.forEach((amount, index) => {
        items.push(
          buildItem({
            id: 0,
            planId: 0,
            kind: "installment",
            sequenceNumber: index + 1,
            label: `Installment ${index + 1}`,
            amount,
            status: "scheduled",
            dueAt: null,
            paidAt: null,
            paymentId: null,
            isInitialPayable: false,
            sortOrder: index + 1,
          }),
        );
      });
    } else {
      const amounts = splitAmountIntoParts(
        Number(input.franchiseFeePrincipal),
        input.installmentMonths,
      );
      amounts.forEach((amount, index) => {
        const isInitialPayable = index === 0;
        items.push(
          buildItem({
            id: 0,
            planId: 0,
            kind: "installment",
            sequenceNumber: index + 1,
            label: `Installment ${index + 1}`,
            amount,
            status: isInitialPayable ? "due" : "scheduled",
            dueAt: null,
            paidAt: null,
            paymentId: null,
            isInitialPayable,
            sortOrder: index + 1,
          }),
        );
      });
    }

    return new ReceivablePlanAggregate({
      id: 0,
      templateId: input.templateId,
      sourceType: RECEIVABLE_SOURCE_TYPE,
      sourceId: input.sourceId,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      agreementId: input.agreementId,
      standing: "awaiting-initial-payment",
      initialPayableItemId: null,
      cycleDay: input.cycleDay,
      shortMonthThresholdDays: input.shortMonthThresholdDays,
      anchorPaidAt: null,
      holdReason: null,
      completedAt: null,
      items,
    });
  }

  static reconstitute(props: ReceivablePlanProps) {
    return new ReceivablePlanAggregate(props);
  }

  get id() {
    return this.props.id;
  }

  get agreementId() {
    return this.props.agreementId;
  }

  get franchiseId() {
    return this.props.franchiseId;
  }

  get franchiseeId() {
    return this.props.franchiseeId;
  }

  get standing() {
    return this.props.standing;
  }

  get initialPayableItemId() {
    return this.props.initialPayableItemId;
  }

  get holdReason() {
    return this.props.holdReason;
  }

  get items() {
    return this.props.items.map((item) =>
      ReceivableItemEntity.reconstitute(item),
    );
  }

  findItemById(id: number) {
    const found = this.props.items.find((item) => item.id === id);
    return found ? ReceivableItemEntity.reconstitute(found) : null;
  }

  initialPayableItem() {
    const byId =
      this.props.initialPayableItemId != null
        ? this.findItemById(this.props.initialPayableItemId)
        : null;
    if (byId) return byId;
    const fallback = this.props.items.find((item) => item.isInitialPayable);
    return fallback ? ReceivableItemEntity.reconstitute(fallback) : null;
  }

  applyCapturedPayment(input: {
    itemId: number;
    paymentId: number;
    paidAt: Date;
  }) {
    const target = this.findItemById(input.itemId);
    if (!target) {
      throw new ReceivableItemNotFoundError();
    }

    const items = this.items.map((item) =>
      item.id === input.itemId
        ? item.markPaid(input.paymentId, input.paidAt).toProps()
        : item.toProps(),
    );

    let anchorPaidAt = this.props.anchorPaidAt;
    if (target.isInitialPayable && !anchorPaidAt) {
      anchorPaidAt = input.paidAt;
      const firstRecurringDueAt = computeFirstRecurringDueDate(
        anchorPaidAt,
        this.props.cycleDay,
        this.props.shortMonthThresholdDays,
      );
      let installmentOffset = 0;
      for (let index = 0; index < items.length; index += 1) {
        const item = items[index];
        if (item.paidAt || item.status === "waived" || item.kind !== "installment") continue;
        if (item.isInitialPayable) continue;
        items[index] = ReceivableItemEntity.reconstitute(item)
          .scheduleDueAt(
            addRecurringCycleMonths(
              firstRecurringDueAt,
              installmentOffset,
              this.props.cycleDay,
            ),
          )
          .toProps();
        installmentOffset += 1;
      }
    }

    const recomputed = ReceivablePlanAggregate.reconstitute({
      ...this.props,
      items,
      anchorPaidAt,
    }).evaluate(input.paidAt);

    return recomputed;
  }

  waiveItem(
    itemId: number,
    now: Date,
    input: { waivedBy: number; waiveReason: string | null },
  ) {
    const target = this.findItemById(itemId);
    if (!target) {
      throw new ReceivableItemNotFoundError();
    }
    if (target.paidAt || target.status === "waived") {
      throw new InvalidReceivablePlanStateError(
        "Only unpaid, non-waived receivable items can be waived",
      );
    }

    const items = this.items.map((item) =>
      item.id === itemId
        ? item.markWaived({ waivedBy: input.waivedBy, waivedAt: now, waiveReason: input.waiveReason }).toProps()
        : item.toProps(),
    );

    // If the initial payable is being waived before any anchor exists,
    // set anchorPaidAt = now and schedule recurring installment due dates
    // (same logic as applyCapturedPayment lines 254-278).
    let anchorPaidAt = this.props.anchorPaidAt;
    if (target.isInitialPayable && !anchorPaidAt) {
      anchorPaidAt = now;
      const firstRecurringDueAt = computeFirstRecurringDueDate(
        anchorPaidAt,
        this.props.cycleDay,
        this.props.shortMonthThresholdDays,
      );
      let installmentOffset = 0;
      for (let index = 0; index < items.length; index += 1) {
        const item = items[index];
        if (item.paidAt || item.status === "waived" || item.kind !== "installment") continue;
        if (item.isInitialPayable) continue;
        items[index] = ReceivableItemEntity.reconstitute(item)
          .scheduleDueAt(
            addRecurringCycleMonths(
              firstRecurringDueAt,
              installmentOffset,
              this.props.cycleDay,
            ),
          )
          .toProps();
        installmentOffset += 1;
      }
    }

    return ReceivablePlanAggregate.reconstitute({
      ...this.props,
      items,
      anchorPaidAt,
    }).evaluate(now);
  }

  rescheduleItemDueAt(itemId: number, dueAt: Date, now: Date) {
    const target = this.findItemById(itemId);
    if (!target) throw new ReceivableItemNotFoundError();
    const items = this.items.map((item) =>
      item.id === itemId ? item.rescheduleDueAt(dueAt).toProps() : item.toProps(),
    );
    return ReceivablePlanAggregate.reconstitute({ ...this.props, items }).evaluate(now);
  }

  evaluate(now: Date) {
    const items = this.items.map((item) => {
      if (item.paidAt || item.status === "waived") return item.toProps();
      if (item.isInitialPayable && !this.props.anchorPaidAt) {
        return item.markDue().toProps();
      }
      if (!item.dueAt) return item.toProps();

      const daysPastDue = calendarDayDiffInTimeZone(now, item.dueAt);
      if (daysPastDue < 0) return item.markScheduled().toProps();
      if (daysPastDue === 0) return item.markDue().toProps();
      return item.markOverdue().toProps();
    });

    const allSettled = items.every((item) => item.paidAt != null || item.status === "waived");
    if (allSettled) {
      return new ReceivablePlanAggregate({
        ...this.props,
        items,
        standing: "completed",
        holdReason: null,
        completedAt: this.props.completedAt ?? now,
      });
    }

    const initial = this.initialPayableItem();
    if (!initial || (!initial.paidAt && initial.status !== "waived")) {
      return new ReceivablePlanAggregate({
        ...this.props,
        items,
        standing: "awaiting-initial-payment",
        holdReason: null,
        completedAt: null,
      });
    }

    const unpaidInstallments = items
      .filter(
        (item) => item.kind === "installment" && !item.paidAt && item.status !== "waived" && item.dueAt,
      )
      .sort((left, right) => {
        const leftAt = left.dueAt?.getTime() ?? 0;
        const rightAt = right.dueAt?.getTime() ?? 0;
        return leftAt - rightAt;
      });

    if (!unpaidInstallments.length) {
      return new ReceivablePlanAggregate({
        ...this.props,
        items,
        standing: "completed",
        holdReason: null,
        completedAt: this.props.completedAt ?? now,
      });
    }

    const mostOverdue = unpaidInstallments.find((item) => {
      if (!item.dueAt) return false;
      return calendarDayDiffInTimeZone(now, item.dueAt) > 0;
    });

    if (!mostOverdue || !mostOverdue.dueAt) {
      return new ReceivablePlanAggregate({
        ...this.props,
        items,
        standing: "current",
        holdReason: null,
        completedAt: null,
      });
    }

    const daysPastDue = calendarDayDiffInTimeZone(now, mostOverdue.dueAt);
    if (daysPastDue > this.props.shortMonthThresholdDays) {
      return new ReceivablePlanAggregate({
        ...this.props,
        items,
        standing: "on-hold",
        holdReason: `${mostOverdue.label} is overdue by ${daysPastDue} days`,
        completedAt: null,
      });
    }

    return new ReceivablePlanAggregate({
      ...this.props,
      items,
      standing: "grace",
      holdReason: null,
      completedAt: null,
    });
  }

  ensureInitialPayableId() {
    if (this.props.initialPayableItemId != null) {
      return this;
    }
    const initial = this.initialPayableItem();
    if (!initial) {
      throw new InvalidReceivablePlanStateError(
        "Receivable plan is missing an initial payable item",
      );
    }
    return new ReceivablePlanAggregate({
      ...this.props,
      initialPayableItemId: initial.id,
    });
  }

  withPersistedIds(input: {
    id: number;
    initialPayableItemId: number;
    items: ReceivableItemProps[];
  }) {
    return new ReceivablePlanAggregate({
      ...this.props,
      id: input.id,
      initialPayableItemId: input.initialPayableItemId,
      items: input.items,
    });
  }

  toProps(): ReceivablePlanProps {
    return {
      ...this.props,
      items: this.props.items.map((item) => ({ ...item })),
    };
  }
}
