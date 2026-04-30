import { ReceivablePlanAggregate } from "@receivables/domain/entities/receivable-plan.aggregate";
import { ReceivableTemplateAggregate } from "@receivables/domain/entities/receivable-template.aggregate";
import {
  RECEIVABLE_CYCLE_DAY,
  RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
  computeFirstRecurringDueDate,
} from "@receivables/domain/value-objects/receivable-cycle-policy.value-object";

describe("Receivable schedule rules", () => {
  it("uses June 3, 2026 when the initial payment lands on April 26, 2026", () => {
    const dueAt = computeFirstRecurringDueDate(
      new Date("2026-04-26T10:00:00.000Z"),
      RECEIVABLE_CYCLE_DAY,
      RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
    );
    expect(dueAt.toISOString()).toBe("2026-06-03T00:00:00.000Z");
  });

  it("uses May 3, 2026 when the initial payment lands on April 20, 2026", () => {
    const dueAt = computeFirstRecurringDueDate(
      new Date("2026-04-20T10:00:00.000Z"),
      RECEIVABLE_CYCLE_DAY,
      RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
    );
    expect(dueAt.toISOString()).toBe("2026-05-03T00:00:00.000Z");
  });

  it("makes down payment the initial payable item and deducts it from installment principal", () => {
    const plan = ReceivablePlanAggregate.createFromTemplate({
      templateId: 11,
      sourceId: "agreement-11",
      agreementId: 11,
      franchiseId: "F-11",
      franchiseeId: 44,
      franchiseFeePrincipal: 1000,
      downPaymentAmount: 100,
      installmentMonths: 3,
      cycleDay: RECEIVABLE_CYCLE_DAY,
      shortMonthThresholdDays: RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
    });

    const props = plan.toProps();
    expect(props.items).toHaveLength(4);
    expect(props.items[0].kind).toBe("down-payment");
    expect(props.items[0].amount).toBe(100);
    expect(props.items[0].isInitialPayable).toBe(true);
    expect(props.items.slice(1).map((item) => item.amount)).toEqual([
      300, 300, 300,
    ]);
  });

  it("uses installment one as the initial payable item when down payment is not configured", () => {
    const plan = ReceivablePlanAggregate.createFromTemplate({
      templateId: 12,
      sourceId: "agreement-12",
      agreementId: 12,
      franchiseId: "F-12",
      franchiseeId: 45,
      franchiseFeePrincipal: 900,
      downPaymentAmount: null,
      installmentMonths: 3,
      cycleDay: RECEIVABLE_CYCLE_DAY,
      shortMonthThresholdDays: RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
    });

    const initial = plan.initialPayableItem();
    expect(initial?.toProps().kind).toBe("installment");
    expect(initial?.toProps().sequenceNumber).toBe(1);
    expect(initial?.toProps().amount).toBe(300);
  });

  it("treats a zero down payment as no down payment", () => {
    const template = ReceivableTemplateAggregate.create({
      sourceDraftId: "draft-13",
      franchiseId: "F-13",
      franchiseeId: 46,
      franchiseFeePrincipal: 900,
      downPaymentAmount: 0,
      installmentMonths: 3,
    });

    expect(template.toProps().downPaymentAmount).toBeNull();

    const plan = ReceivablePlanAggregate.createFromTemplate({
      templateId: 13,
      sourceId: "agreement-13",
      agreementId: 13,
      franchiseId: "F-13",
      franchiseeId: 46,
      franchiseFeePrincipal: 900,
      downPaymentAmount: template.toProps().downPaymentAmount,
      installmentMonths: 3,
      cycleDay: RECEIVABLE_CYCLE_DAY,
      shortMonthThresholdDays: RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
    });

    const props = plan.toProps();
    expect(props.items).toHaveLength(3);
    expect(props.items.every((item) => item.kind === "installment")).toBe(true);
    expect(plan.initialPayableItem()?.toProps().sequenceNumber).toBe(1);
    expect(props.items.map((item) => item.amount)).toEqual([300, 300, 300]);
  });
});
