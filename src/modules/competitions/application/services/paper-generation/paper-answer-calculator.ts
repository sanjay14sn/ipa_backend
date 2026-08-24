export function calculateAnswerFromRows(rows: string[]): number {
  let sum = 0;
  for (const raw of rows) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const multMatch = trimmed.match(/^(-?\d+)\s*[×x*]\s*(-?\d+)$/i);
    if (multMatch) {
      return Number(multMatch[1]) * Number(multMatch[2]);
    }

    const divMatch = trimmed.match(/^(-?\d+)\s*[÷/]\s*(-?\d+)$/i);
    if (divMatch) {
      const divisor = Number(divMatch[2]);
      if (divisor === 0) return NaN;
      return Number(divMatch[1]) / divisor;
    }

    const isNegative = trimmed.startsWith("-");
    const isPositive = trimmed.startsWith("+");
    const numStr = isNegative || isPositive ? trimmed.slice(1) : trimmed;
    const val = Number(numStr);
    if (!Number.isFinite(val)) continue;

    if (isNegative) sum -= val;
    else sum += val;
  }
  return sum;
}
