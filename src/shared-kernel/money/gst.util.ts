const _parsed = Number(process.env.GST_RATE);
export const GST_RATE = Number.isFinite(_parsed) && _parsed > 0 && _parsed < 1 ? _parsed : 0.18;

export interface GstBreakdown {
  base: number;
  gst: number;
  payable: number;
  inclusive: boolean;
}

/**
 * Compute the GST-aware payable for any franchise-fee-derived amount.
 *
 * - `inclusive=true`  → the input already contains GST, payable = base.
 * - `inclusive=false` → the input is the net amount, add 18% to derive payable.
 *
 * The same helper is used for the lump-sum franchise fee and for each
 * receivable item (down payment + monthly installments) since installments
 * are split from the franchise fee and inherit its GST treatment.
 */
export function applyGstToFranchiseFee(
  amount: number | null | undefined,
  isInclusive: boolean | null | undefined,
): GstBreakdown {
  const base = Number(amount) || 0;
  const inclusive = isInclusive === true;
  if (inclusive) {
    return { base, gst: 0, payable: base, inclusive: true };
  }
  const gst = roundPaise(base * GST_RATE);
  const payable = roundPaise(base + gst);
  return { base, gst, payable, inclusive: false };
}

function roundPaise(value: number): number {
  return Math.round(value * 100) / 100;
}
