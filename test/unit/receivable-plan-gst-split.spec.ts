import { ReceivablePlanAggregate } from "@receivables/domain/entities/receivable-plan.aggregate";

const baseInput = {
  agreementId: 100,
  installmentMonths: 12,
  cycleDay: 5,
  shortMonthThresholdDays: 3,
  downPaymentAmount: null as number | null,
};

describe("ReceivablePlanAggregate.createAnchoredFromTerms — GST split", () => {
  it("when gstInclusive=true, every item has payable === principal and gst === 0", () => {
    const plan = ReceivablePlanAggregate.createAnchoredFromTerms({
      ...baseInput,
      principal: 120_000,
      gstInclusive: true,
    });
    const props = plan.toProps();
    expect(props.items).toHaveLength(12);
    for (const item of props.items) {
      expect(item.gstAmount).toBe(0);
      expect(item.payableAmount).toBe(item.principalAmount);
      expect(item.isGstInclusive).toBe(true);
    }
  });

  it("when gstInclusive=false, every item gets +18% surcharge", () => {
    const plan = ReceivablePlanAggregate.createAnchoredFromTerms({
      ...baseInput,
      principal: 120_000,
      gstInclusive: false,
    });
    const props = plan.toProps();
    expect(props.items).toHaveLength(12);
    for (const item of props.items) {
      // gst should be ~18% of principal (rounded to paise)
      expect(item.gstAmount).toBeCloseTo(item.principalAmount * 0.18, 2);
      expect(item.payableAmount).toBeCloseTo(
        item.principalAmount + item.gstAmount,
        2,
      );
      expect(item.isGstInclusive).toBe(false);
    }
  });

  it("when gstInclusive=null, treated as exclusive (conservative default — adds GST)", () => {
    const plan = ReceivablePlanAggregate.createAnchoredFromTerms({
      ...baseInput,
      principal: 120_000,
      gstInclusive: null,
    });
    const props = plan.toProps();
    for (const item of props.items) {
      expect(item.gstAmount).toBeCloseTo(item.principalAmount * 0.18, 2);
      expect(item.payableAmount).toBeCloseTo(
        item.principalAmount + item.gstAmount,
        2,
      );
      expect(item.isGstInclusive).toBe(false);
    }
  });

  it("with a down payment: down payment + installments all carry GST when exclusive", () => {
    const plan = ReceivablePlanAggregate.createAnchoredFromTerms({
      ...baseInput,
      principal: 120_000,
      downPaymentAmount: 24_000,
      gstInclusive: false,
    });
    const props = plan.toProps();
    expect(props.items[0].kind).toBe("down-payment");
    expect(props.items[0].principalAmount).toBe(24_000);
    expect(props.items[0].gstAmount).toBeCloseTo(24_000 * 0.18, 2);

    const installments = props.items.filter(
      (item) => item.kind === "installment",
    );
    expect(installments).toHaveLength(12);
    const installmentPrincipal = installments.reduce(
      (sum, item) => sum + item.principalAmount,
      0,
    );
    expect(installmentPrincipal).toBeCloseTo(120_000 - 24_000, 2);
  });

  it("renewal agreements produce renewal-fee installments with the same split", () => {
    const plan = ReceivablePlanAggregate.createAnchoredFromTerms({
      ...baseInput,
      principal: 120_000,
      installmentKind: "renewal-fee",
      gstInclusive: false,
    });
    const props = plan.toProps();
    expect(props.items).toHaveLength(12);
    for (const item of props.items) {
      expect(item.kind).toBe("renewal-fee");
      expect(item.gstAmount).toBeCloseTo(item.principalAmount * 0.18, 2);
    }
  });

  it("sum of item principal equals franchise-fee principal (no GST leakage into principal)", () => {
    const plan = ReceivablePlanAggregate.createAnchoredFromTerms({
      ...baseInput,
      principal: 123_456,
      gstInclusive: false,
    });
    const props = plan.toProps();
    const total = props.items.reduce(
      (sum, item) => sum + item.principalAmount,
      0,
    );
    expect(total).toBeCloseTo(123_456, 2);
  });
});
