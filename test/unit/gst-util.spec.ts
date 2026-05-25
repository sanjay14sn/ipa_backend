import {
  applyGstToFranchiseFee,
  GST_RATE,
} from "@billing/application/services/gst.util";

describe("applyGstToFranchiseFee", () => {
  it("treats `inclusive=true` as already containing GST (no surcharge)", () => {
    const result = applyGstToFranchiseFee(100000, true);
    expect(result).toEqual({
      base: 100000,
      gst: 0,
      payable: 100000,
      inclusive: true,
    });
  });

  it("adds 18% GST when `inclusive=false`", () => {
    const result = applyGstToFranchiseFee(100000, false);
    expect(result.base).toBe(100000);
    expect(result.gst).toBe(18000);
    expect(result.payable).toBe(118000);
    expect(result.inclusive).toBe(false);
  });

  it("treats `inclusive=null` as exclusive — adds GST (conservative default)", () => {
    expect(applyGstToFranchiseFee(50000, null)).toEqual({
      base: 50000,
      gst: 9000,
      payable: 59000,
      inclusive: false,
    });
  });

  it("treats `inclusive=undefined` as exclusive — adds GST", () => {
    expect(applyGstToFranchiseFee(50000, undefined)).toEqual({
      base: 50000,
      gst: 9000,
      payable: 59000,
      inclusive: false,
    });
  });

  it("returns zeros for null/undefined/zero amounts", () => {
    expect(applyGstToFranchiseFee(null, false)).toEqual({
      base: 0,
      gst: 0,
      payable: 0,
      inclusive: false,
    });
    expect(applyGstToFranchiseFee(undefined, true)).toEqual({
      base: 0,
      gst: 0,
      payable: 0,
      inclusive: true,
    });
    expect(applyGstToFranchiseFee(0, false)).toEqual({
      base: 0,
      gst: 0,
      payable: 0,
      inclusive: false,
    });
  });

  it("rounds GST to paise (two decimals)", () => {
    // 1 * 0.18 = 0.18 — exact.
    expect(applyGstToFranchiseFee(1, false).gst).toBe(0.18);
    // 0.05 * 0.18 = 0.009 → rounds to 0.01
    const small = applyGstToFranchiseFee(0.05, false);
    expect(small.gst).toBe(0.01);
    expect(small.payable).toBe(0.06);
    // 123.45 * 0.18 = 22.221 → rounds to 22.22
    const mid = applyGstToFranchiseFee(123.45, false);
    expect(mid.gst).toBe(22.22);
    expect(mid.payable).toBe(145.67);
  });

  it("exports GST_RATE = 0.18", () => {
    expect(GST_RATE).toBe(0.18);
  });
});
