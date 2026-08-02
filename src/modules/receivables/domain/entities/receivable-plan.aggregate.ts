import {
  addRecurringCycleMonths,
  calendarDayDiffInTimeZone,
  computeFirstRecurringDueDate,
  RECEIVABLE_CYCLE_DAY,
  RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
} from "../value-objects/receivable-cycle-policy.value-object";
import {
  ReceivableScheduleMode,
  ReceivableStanding,
} from "../value-objects/receivable-standing.value-object";
import {
  InvalidReceivablePlanStateError,
  ReceivableItemNotFoundError,
  ReceivableItemSequenceLockedError,
  ReceivablePlanFrozenError,
} from "../../receivables.errors";
import {
  ReceivableItemEntity,
  ReceivableItemProps,
} from "./receivable-item.entity";
import { applyGstToFranchiseFee } from "@billing/application/services/gst.util";

export interface ReceivablePlanProps {
  id: number;
  /** The only party linkage — everything else resolves through the agreement. */
  agreementId: number;
  /** anchored = date-driven EMI; sequential = CI training unlock order. */
  scheduleMode: ReceivableScheduleMode;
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

export type SettlementInput =
  | { itemId: number; type: "paid"; paymentId: number; paidAt: Date }
  | {
      itemId: number;
      type: "waived";
      waivedBy: number | null;
      waivedAt: Date;
      waiveReason: string | null;
    };

export type CarriedItemInput = ReceivableItemProps & {
  carriedFromAgreementId: number;
};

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

const INERT_STANDINGS: readonly ReceivableStanding[] = ["frozen", "closed"];

/**
 * The receivable plan — the money owed under ONE agreement (unique per
 * agreement). Two schedule modes share the aggregate: anchored plans run the
 * EMI due-date machine (cycle day, grace, hold); sequential plans (CI
 * training fees) unlock strictly by sortOrder with no dates. Settlement is
 * one transition for pay AND waive; supersession/void resolve leftovers via
 * carry/cancel; agreement expiry freezes the plan.
 */
export class ReceivablePlanAggregate {
  private constructor(private readonly props: ReceivablePlanProps) {}

  /** Date-driven EMI plan derived from FRANCHISE/PROGRAM agreement terms. */
  static createAnchoredFromTerms(input: {
    agreementId: number;
    principal: number;
    downPaymentAmount: number | null;
    installmentMonths: number;
    /** 'renewal-fee' for origin=RENEWAL agreements (labels + reporting). */
    installmentKind?: "installment" | "renewal-fee";
    /**
     * Mirror of the agreement's gst.franchiseFee flag. When `false` or `null`,
     * each item carries an 18% GST surcharge so the Razorpay charge matches
     * `payableAmount`. `true` → inclusive (no surcharge).
     */
    gstInclusive: boolean | null;
    cycleDay?: number;
    shortMonthThresholdDays?: number;
  }) {
    if (!Number.isInteger(input.installmentMonths) || input.installmentMonths < 1) {
      throw new InvalidReceivablePlanStateError(
        "installmentMonths must be >= 1 for an anchored plan",
      );
    }
    const kind = input.installmentKind ?? "installment";
    const labelPrefix = kind === "renewal-fee" ? "Renewal installment" : "Installment";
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
        | "metadata"
      > & { amount: number },
    ): ReceivableItemProps => {
      const { amount, ...rest } = base;
      const breakdown = applyGstToFranchiseFee(amount, input.gstInclusive);
      return {
        ...rest,
        principalAmount: breakdown.base,
        gstAmount: breakdown.gst,
        payableAmount: breakdown.payable,
        isGstInclusive: breakdown.inclusive,
        waivedAt: null,
        waivedBy: null,
        waiveReason: null,
        metadata: null,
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
        Number(input.principal) - Number(downPaymentAmount),
        input.installmentMonths,
      );
      amounts.forEach((amount, index) => {
        items.push(
          buildItem({
            id: 0,
            planId: 0,
            kind,
            sequenceNumber: index + 1,
            label: `${labelPrefix} ${index + 1}`,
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
        Number(input.principal),
        input.installmentMonths,
      );
      amounts.forEach((amount, index) => {
        const isInitialPayable = index === 0;
        items.push(
          buildItem({
            id: 0,
            planId: 0,
            kind,
            sequenceNumber: index + 1,
            label: `${labelPrefix} ${index + 1}`,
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
      agreementId: input.agreementId,
      scheduleMode: "anchored",
      standing: "awaiting-initial-payment",
      initialPayableItemId: null,
      cycleDay: input.cycleDay ?? RECEIVABLE_CYCLE_DAY,
      shortMonthThresholdDays:
        input.shortMonthThresholdDays ?? RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
      anchorPaidAt: null,
      holdReason: null,
      completedAt: null,
      items,
    });
  }

  /**
   * Sequential CI training-fee plan derived from a CI agreement's
   * terms.trainingPlan. No dates: the first unsettled item is `due`, the rest
   * `scheduled`; fee=0 rows are born waived (auto-unlock).
   */
  static createSequentialFromTerms(input: {
    agreementId: number;
    rows: {
      order: number;
      label: string;
      levelFrom: number;
      levelTo: number;
      fee: number;
      trainingLevelIds?: {
        id: number;
        name: string;
        code: string;
        displayOrder: number;
      }[];
    }[];
    now?: Date;
  }) {
    if (!input.rows.length) {
      throw new InvalidReceivablePlanStateError(
        "A sequential plan requires at least one training-fee row",
      );
    }
    const now = input.now ?? new Date();
    const sorted = [...input.rows].sort((a, b) => a.order - b.order);
    let firstUnsettledSeen = false;
    const items: ReceivableItemProps[] = sorted.map((row) => {
      const fee = Number(row.fee);
      const zeroFee = !Number.isFinite(fee) || fee <= 0;
      let status: ReceivableItemProps["status"];
      if (zeroFee) {
        status = "waived";
      } else if (!firstUnsettledSeen) {
        status = "due";
        firstUnsettledSeen = true;
      } else {
        status = "scheduled";
      }
      return {
        id: 0,
        planId: 0,
        kind: "training-fee",
        sequenceNumber: row.order,
        label: row.label,
        principalAmount: zeroFee ? 0 : fee,
        gstAmount: 0,
        payableAmount: zeroFee ? 0 : fee,
        isGstInclusive: true,
        status,
        dueAt: null,
        paidAt: null,
        paymentId: null,
        isInitialPayable: false,
        sortOrder: row.order,
        waivedAt: zeroFee ? now : null,
        waivedBy: null,
        waiveReason: zeroFee ? "auto-waived: zero fee" : null,
        metadata: {
          levelFrom: row.levelFrom,
          levelTo: row.levelTo,
          ...(row.trainingLevelIds?.length
            ? { trainingLevelIds: row.trainingLevelIds }
            : {}),
        },
      };
    });

    const allSettled = items.every((i) => i.status === "waived");
    return new ReceivablePlanAggregate({
      id: 0,
      agreementId: input.agreementId,
      scheduleMode: "sequential",
      standing: allSettled ? "completed" : "current",
      initialPayableItemId: null,
      cycleDay: RECEIVABLE_CYCLE_DAY,
      shortMonthThresholdDays: RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
      anchorPaidAt: null,
      holdReason: null,
      completedAt: allSettled ? now : null,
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

  get scheduleMode() {
    return this.props.scheduleMode;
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

  /** Items whose money question is still open (not paid/waived/cancelled). */
  unsettledItems(): ReceivableItemEntity[] {
    return this.items
      .filter((item) => !item.isTerminal)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  private assertMutable() {
    if (INERT_STANDINGS.includes(this.props.standing)) {
      throw new ReceivablePlanFrozenError();
    }
  }

  /**
   * THE settlement transition — pay or waive, any kind. Sequential PAY
   * enforces unlock order (every lower-sortOrder non-cancelled item settled
   * first); waives stay order-free (admin discretion). Settling the initial
   * payable of an anchored plan sets the anchor and schedules the recurring
   * due dates once.
   */
  applySettlement(input: SettlementInput) {
    this.assertMutable();
    const target = this.findItemById(input.itemId);
    if (!target) {
      throw new ReceivableItemNotFoundError();
    }
    if (target.isTerminal) {
      throw new InvalidReceivablePlanStateError(
        `Receivable item is already ${target.status}`,
      );
    }
    if (
      input.type === "paid" &&
      this.props.scheduleMode === "sequential"
    ) {
      const blocked = this.items.some(
        (item) =>
          item.sortOrder < target.sortOrder &&
          item.status !== "cancelled" &&
          !item.isSettled,
      );
      if (blocked) {
        throw new ReceivableItemSequenceLockedError();
      }
    }

    const at = input.type === "paid" ? input.paidAt : input.waivedAt;
    const items = this.items.map((item) => {
      if (item.id !== input.itemId) return item.toProps();
      return input.type === "paid"
        ? item.markPaid(input.paymentId, input.paidAt).toProps()
        : item
            .markWaived({
              waivedBy: input.waivedBy,
              waivedAt: input.waivedAt,
              waiveReason: input.waiveReason,
            })
            .toProps();
    });

    let anchorPaidAt = this.props.anchorPaidAt;
    if (
      this.props.scheduleMode === "anchored" &&
      target.isInitialPayable &&
      !anchorPaidAt
    ) {
      anchorPaidAt = at;
      this.scheduleAnchoredInstallments(items, anchorPaidAt);
    }

    return ReceivablePlanAggregate.reconstitute({
      ...this.props,
      items,
      anchorPaidAt,
    }).evaluate(at);
  }

  /** One home for the anchor-derived recurring due-date schedule (in place). */
  private scheduleAnchoredInstallments(
    items: ReceivableItemProps[],
    anchorAt: Date,
  ): void {
    const firstRecurringDueAt = computeFirstRecurringDueDate(
      anchorAt,
      this.props.cycleDay,
      this.props.shortMonthThresholdDays,
    );
    let installmentOffset = 0;
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      if (
        item.paidAt ||
        item.status === "waived" ||
        item.status === "cancelled" ||
        (item.kind !== "installment" && item.kind !== "renewal-fee")
      ) {
        continue;
      }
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

  /**
   * Carry a superseded predecessor's unsettled items onto this (successor)
   * plan. Prepends via negative sortOrder (existing rows untouched); anchored
   * carried items are re-dated from carry time — stale predecessor due dates
   * would flip the successor on-hold on day one; sequential carries get no
   * dates (choreography re-evaluates).
   */
  prependCarriedItems(carried: CarriedItemInput[], now: Date) {
    this.assertMutable();
    if (!carried.length) return this;
    const minExisting = this.props.items.length
      ? Math.min(...this.props.items.map((i) => i.sortOrder))
      : 0;
    const base = minExisting - carried.length;

    const firstRecurringDueAt = computeFirstRecurringDueDate(
      now,
      this.props.cycleDay,
      this.props.shortMonthThresholdDays,
    );

    const newItems: ReceivableItemProps[] = carried.map((src, index) => ({
      ...src,
      id: 0,
      planId: this.props.id,
      status: "scheduled",
      dueAt:
        this.props.scheduleMode === "anchored"
          ? addRecurringCycleMonths(firstRecurringDueAt, index, this.props.cycleDay)
          : null,
      paidAt: null,
      paymentId: null,
      isInitialPayable: false,
      sortOrder: base + index,
      label: src.label.endsWith(" (carried)") ? src.label : `${src.label} (carried)`,
      metadata: {
        ...(src.metadata ?? {}),
        carriedFromItemId: src.id,
        carriedFromAgreementId: src.carriedFromAgreementId,
      },
    }));

    return ReceivablePlanAggregate.reconstitute({
      ...this.props,
      items: [...newItems, ...this.props.items],
    }).evaluate(now);
  }

  /** Cancel every unsettled item (supersession 'cancel' / void resolution). */
  cancelUnpaid(now: Date): {
    plan: ReceivablePlanAggregate;
    cancelledItems: ReceivableItemEntity[];
  } {
    const cancelled: ReceivableItemEntity[] = [];
    const items = this.items.map((item) => {
      if (item.isTerminal) return item.toProps();
      const next = item.markCancelled();
      cancelled.push(next);
      return next.toProps();
    });
    return {
      plan: ReceivablePlanAggregate.reconstitute({
        ...this.props,
        items,
        holdReason: null,
        completedAt: this.props.completedAt ?? now,
      }),
      cancelledItems: cancelled,
    };
  }

  /** Terminal resolution after supersession/void. Idempotent. */
  close(now: Date) {
    if (this.props.standing === "closed") return this;
    return ReceivablePlanAggregate.reconstitute({
      ...this.props,
      standing: "closed",
      holdReason: null,
      completedAt: this.props.completedAt ?? now,
    });
  }

  /** Agreement expired without resolution: items go inert. Idempotent. */
  freeze() {
    if (
      this.props.standing === "frozen" ||
      this.props.standing === "closed" ||
      this.props.standing === "completed"
    ) {
      return this;
    }
    return ReceivablePlanAggregate.reconstitute({
      ...this.props,
      standing: "frozen",
      holdReason: null,
    });
  }

  /** Reactivation path (kept as an aggregate capability; no route exposes it yet). */
  unfreeze(now: Date) {
    if (this.props.standing !== "frozen") return this;
    return ReceivablePlanAggregate.reconstitute({
      ...this.props,
      standing: "current",
    }).evaluate(now);
  }

  rescheduleItemDueAt(itemId: number, dueAt: Date, now: Date) {
    this.assertMutable();
    const target = this.findItemById(itemId);
    if (!target) throw new ReceivableItemNotFoundError();
    if (target.kind === "training-fee") {
      throw new InvalidReceivablePlanStateError(
        "Training-fee items are sequential and carry no due dates",
      );
    }
    const items = this.items.map((item) =>
      item.id === itemId ? item.rescheduleDueAt(dueAt).toProps() : item.toProps(),
    );
    return ReceivablePlanAggregate.reconstitute({ ...this.props, items }).evaluate(now);
  }

  evaluate(now: Date) {
    // Inert plans never re-evaluate — resolution comes from carry/cancel/close.
    if (INERT_STANDINGS.includes(this.props.standing)) {
      return this;
    }

    if (this.props.scheduleMode === "sequential") {
      return this.evaluateSequential(now);
    }
    return this.evaluateAnchored(now);
  }

  /** Sequential: first unsettled (non-cancelled) item is due; standing never gates. */
  private evaluateSequential(now: Date) {
    let dueAssigned = false;
    const items = this.items
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => {
        if (item.isTerminal) return item.toProps();
        if (!dueAssigned) {
          dueAssigned = true;
          return item.markDue().toProps();
        }
        return item.markScheduled().toProps();
      });

    const allSettled = items.every((i) =>
      ["paid", "waived", "cancelled"].includes(i.status),
    );
    return ReceivablePlanAggregate.reconstitute({
      ...this.props,
      items,
      standing: allSettled ? "completed" : "current",
      holdReason: null,
      completedAt: allSettled ? (this.props.completedAt ?? now) : null,
    });
  }

  private evaluateAnchored(now: Date) {
    const items = this.items.map((item) => {
      if (item.isTerminal) return item.toProps();
      if (item.isInitialPayable && !this.props.anchorPaidAt) {
        return item.markDue().toProps();
      }
      if (!item.dueAt) return item.toProps();

      const daysPastDue = calendarDayDiffInTimeZone(now, item.dueAt);
      if (daysPastDue < 0) return item.markScheduled().toProps();
      if (daysPastDue === 0) return item.markDue().toProps();
      return item.markOverdue().toProps();
    });

    const allSettled = items.every((item) =>
      ["paid", "waived", "cancelled"].includes(item.status),
    );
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
    if (initial && !initial.isTerminal) {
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
        (item) =>
          (item.kind === "installment" || item.kind === "renewal-fee") &&
          !["paid", "waived", "cancelled"].includes(item.status) &&
          item.dueAt,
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
        standing: "current",
        holdReason: null,
        completedAt: null,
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

  /**
   * Re-derive `initialPayableItemId` from the item actually flagged
   * `isInitialPayable`, and return a plan whose pointer agrees with its items.
   *
   * C2/A1: this used to return early whenever the pointer was merely non-null,
   * which trusted a STALE pointer. `rebuildPlanForEditedTerms` deletes and
   * re-inserts every item with fresh ids, and the column has no FK to null it,
   * so after a terms edit the header still pointed at a deleted row. The
   * settlement gate compares `initialPayableItemId === settledItem.id`, so that
   * comparison was permanently false and the agreement could never activate —
   * the franchisee pays and stays locked out. Validate, don't assume.
   */
  ensureInitialPayableId() {
    if (this.props.scheduleMode === "sequential") return this; // no initial payable
    const flagged = this.props.items.find((item) => item.isInitialPayable);
    if (!flagged) {
      throw new InvalidReceivablePlanStateError(
        "Receivable plan is missing an initial payable item",
      );
    }
    if (this.props.initialPayableItemId === flagged.id) {
      return this;
    }
    return new ReceivablePlanAggregate({
      ...this.props,
      initialPayableItemId: flagged.id,
    });
  }

  withPersistedIds(input: {
    id: number;
    initialPayableItemId: number | null;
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
