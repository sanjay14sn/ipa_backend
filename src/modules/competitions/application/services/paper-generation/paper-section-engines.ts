import {
  buildRowDigitSpecs,
  pickCompositionPattern,
} from "./paper-digit-composition";
import {
  InterpretedSectionRules,
  randomInt,
  sampleExactDigitValue,
} from "./paper-generation.types";

export type MentalRowOp = "+" | "-";

const OPERAND_SAMPLE_ATTEMPTS = 16;

function normalizeMentalOps(ops: string[]): MentalRowOp[] {
  return ops.filter((op): op is MentalRowOp => op === "+" || op === "-");
}

function parseOperationTokens(pattern: string, allowed: MentalRowOp[]): MentalRowOp[] {
  const fallback = allowed[0] ?? "+";
  return pattern
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      const op: MentalRowOp = token.startsWith("-") ? "-" : "+";
      return allowed.includes(op) ? op : fallback;
    });
}

function pickRandomOp(allowed: MentalRowOp[], rng: () => number): MentalRowOp {
  if (!allowed.length) return "+";
  return allowed[Math.floor(rng() * allowed.length)] ?? allowed[0];
}

/** Resolve all row-gap ops for one question before digit/operand sampling. */
export function buildOperationSequence(
  rule: InterpretedSectionRules,
  operationCount: number,
  rng: () => number = Math.random,
): MentalRowOp[] {
  const allowed = normalizeMentalOps(rule.ops);
  if (!allowed.length) {
    return Array.from({ length: operationCount }, () => "+");
  }
  if (allowed.length === 1) {
    return Array.from({ length: operationCount }, () => allowed[0]);
  }

  if (rule.followingNumbersSign === "Negative Only" && allowed.includes("-")) {
    return Array.from({ length: operationCount }, () => "-");
  }

  if (rule.operationPattern === "custom" || rule.operationPattern === "model") {
    const tokens = parseOperationTokens(rule.customOperationPattern, allowed);
    if (tokens.length) {
      return Array.from({ length: operationCount }, (_, index) => tokens[index % tokens.length]);
    }
    if (rule.operationPattern === "model") {
      const alternating = allowed.includes("-") && allowed.includes("+")
        ? (["-", "+"] as MentalRowOp[])
        : allowed;
      return Array.from({ length: operationCount }, (_, index) => alternating[index % alternating.length]);
    }
  }

  return Array.from({ length: operationCount }, () => pickRandomOp(allowed, rng));
}

function sampleRowValue(
  spec: { digits: number; min: number; max: number },
  rule: InterpretedSectionRules,
): number {
  let value = sampleExactDigitValue(spec.digits, spec.min, spec.max);
  if (!rule.zeroAllowed && value === 0) {
    value = Math.max(spec.min, 1);
  }
  return value;
}

function applyFirstNumberSign(value: number, rule: InterpretedSectionRules): number {
  if (rule.firstNumberSign === "Positive") return Math.abs(value) || rule.minRange || 1;
  if (rule.firstNumberSign === "Negative") return -Math.abs(value || rule.minRange || 1);
  if (rule.firstNumberSign === "Either" && Math.random() > 0.5) {
    return -Math.abs(value || rule.minRange || 1);
  }
  return value;
}

function pickValidOperand(
  spec: { digits: number; min: number; max: number },
  running: number,
  op: MentalRowOp,
  rule: InterpretedSectionRules,
): number | null {
  const minBound = Math.max(spec.min, Math.pow(10, spec.digits - 1));
  const maxBound = Math.min(spec.max, Math.pow(10, spec.digits) - 1);
  if (maxBound < minBound) return null;

  let low = minBound;
  let high = maxBound;

  if (!rule.zeroAllowed) {
    low = Math.max(low, 1);
  }

  if (op === "-") {
    if (!rule.negativeAllowed) {
      high = Math.min(high, running - Math.max(rule.minAnswer, 0));
    } else {
      high = Math.min(high, running - rule.minAnswer);
    }
    if (!rule.zeroAllowed) {
      high = Math.min(high, running - 1);
    }
  } else {
    high = Math.min(high, rule.maxAnswer - running);
    if (!rule.zeroAllowed && running === 0) {
      low = Math.max(low, 1);
    }
  }

  if (high < low) return null;
  return sampleExactDigitValue(spec.digits, low, high);
}

function sampleOperandForOp(
  spec: { digits: number; min: number; max: number },
  running: number,
  op: MentalRowOp,
  rule: InterpretedSectionRules,
): number | null {
  for (let attempt = 0; attempt < OPERAND_SAMPLE_ATTEMPTS; attempt++) {
    const value = pickValidOperand(spec, running, op, rule);
    if (value !== null) return value;
  }
  return null;
}

function resolveOperandForRow(
  spec: { digits: number; min: number; max: number },
  running: number,
  plannedOp: MentalRowOp,
  rule: InterpretedSectionRules,
): { op: MentalRowOp; value: number } {
  let op = plannedOp;
  let value = sampleOperandForOp(spec, running, op, rule);

  if (value === null && rule.operationPattern === "random") {
    const allowed = normalizeMentalOps(rule.ops).filter((candidate) => candidate !== op);
    for (const alternate of allowed) {
      const alternateValue = sampleOperandForOp(spec, running, alternate, rule);
      if (alternateValue !== null) {
        op = alternate;
        value = alternateValue;
        break;
      }
    }
  }

  if (value === null) {
    value = sampleRowValue(spec, rule);
  }

  return { op, value };
}

export function generateMentalCandidate(rule: InterpretedSectionRules): string[] {
  const pattern =
    rule.digitComposition.mode === "model"
      ? pickCompositionPattern(rule.digitComposition)
      : null;

  const rowSpecs = buildRowDigitSpecs(
    rule.digitComposition,
    pattern,
    rule.rowsPerQuestion,
    rule.digitPositionPattern,
    rule.fixedDigitPositions,
    rule.customDigitPositions,
  );

  const operationSequence = buildOperationSequence(rule, Math.max(0, rule.rowsPerQuestion - 1));

  let running = applyFirstNumberSign(sampleRowValue(rowSpecs[0], rule), rule);
  if (!rule.zeroAllowed && running === 0) running = Math.max(rowSpecs[0].min, 1);
  if (!rule.negativeAllowed && running < 0) running = Math.abs(running) || 1;
  if (running < rule.minAnswer || running > rule.maxAnswer) {
    running = Math.min(Math.max(running, rule.minAnswer || rowSpecs[0].min), rule.maxAnswer);
  }

  const rows: string[] = [String(running)];

  for (let i = 1; i < rule.rowsPerQuestion; i++) {
    const plannedOp = operationSequence[i - 1] ?? normalizeMentalOps(rule.ops)[0] ?? "+";
    const { op, value } = resolveOperandForRow(rowSpecs[i], running, plannedOp, rule);

    if (op === "-") {
      running -= value;
      rows.push(`-${value}`);
    } else {
      running += value;
      rows.push(`+${value}`);
    }
  }

  return rows;
}

export function generateMultiplicationCandidate(rule: InterpretedSectionRules): string[] {
  const firstDigits = rule.firstOperandDigits.match(/(\d+)/)?.[1];
  const secondDigits = rule.secondOperandDigits.match(/(\d+)/)?.[1];
  const first = firstDigits
    ? sampleExactDigitValue(Number(firstDigits), rule.minFirstOperand, rule.maxFirstOperand)
    : randomInt(rule.minFirstOperand, rule.maxFirstOperand);
  const second = secondDigits
    ? sampleExactDigitValue(Number(secondDigits), rule.minSecondOperand, rule.maxSecondOperand)
    : randomInt(rule.minSecondOperand, rule.maxSecondOperand);
  return [`${first} × ${second}`];
}

export function generateDivisionCandidate(rule: InterpretedSectionRules): string[] {
  const divisor = randomInt(rule.minDivisor, rule.maxDivisor);
  const minQuotient = Math.max(2, Math.ceil(rule.minDividend / divisor));
  const maxQuotient = Math.floor(rule.maxDividend / divisor);
  const quotient = randomInt(minQuotient, Math.max(minQuotient, maxQuotient));
  let dividend = divisor * quotient;
  if (dividend < rule.minDividend) {
    dividend = divisor * Math.ceil(rule.minDividend / divisor);
  }
  return [`${dividend} ÷ ${divisor}`];
}

export function generateCandidateRows(rule: InterpretedSectionRules): string[] {
  if (rule.type === "Multiplication") return generateMultiplicationCandidate(rule);
  if (rule.type === "Division") return generateDivisionCandidate(rule);
  return generateMentalCandidate(rule);
}
