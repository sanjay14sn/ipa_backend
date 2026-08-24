import { calculateAnswerFromRows } from "./paper-answer-calculator";
import {
  buildRowDigitSpecs,
  matchesAnyCompositionPattern,
  normalizeCompositionPatterns,
  patternDigitWidths,
  rangeForDigitInGroups,
} from "./paper-digit-composition";
import type { PaperRulesConfig } from "../../dtos/paper-rules.dto";
import {
  digitCount,
  digitsFromLabel,
  GeneratedPaperQuestion,
  InterpretedSectionRules,
  QuestionValidationResult,
} from "./paper-generation.types";
import { interpretSectionRules } from "./paper-rule-interpreter";

function parseMentalValue(row: string): { value: number; op: "+" | "-" | "start" } | null {
  const trimmed = row.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("-")) {
    const n = Number(trimmed.slice(1));
    return Number.isFinite(n) ? { value: n, op: "-" } : null;
  }
  if (trimmed.startsWith("+")) {
    const n = Number(trimmed.slice(1));
    return Number.isFinite(n) ? { value: n, op: "+" } : null;
  }
  const n = Number(trimmed);
  return Number.isFinite(n) ? { value: n, op: "start" } : null;
}

function findMatchingCompositionPattern(
  rule: InterpretedSectionRules,
  rowDigitWidths: number[],
) {
  const composition = rule.digitComposition;
  const mode = composition.mode ?? "uniform";
  if (mode !== "model") return null;

  const multiset = [...rowDigitWidths].sort((a, b) => a - b).join(",");
  for (const pattern of normalizeCompositionPatterns(composition)) {
    const expected = [...patternDigitWidths(pattern)].sort((a, b) => a - b).join(",");
    if (multiset === expected) return pattern;
  }
  return null;
}

function getRowDigitSpecsForValidation(
  rows: string[],
  rule: InterpretedSectionRules,
): Array<{ digits: number; min: number; max: number }> {
  const parsed = rows.map(parseMentalValue);
  const widths = parsed.map((entry) => (entry ? digitCount(entry.value) : 1));
  const match = matchesAnyCompositionPattern(rule.digitComposition, widths);

  if (!match.valid) {
    return widths.map((digits) => ({
      digits,
      min: rule.minRange,
      max: rule.maxRange,
    }));
  }

  if (rule.digitPositionPattern === "fixed" || rule.digitPositionPattern === "custom") {
    const pattern = findMatchingCompositionPattern(rule, widths);
    return buildRowDigitSpecs(
      rule.digitComposition,
      pattern,
      rows.length,
      rule.digitPositionPattern,
      rule.fixedDigitPositions,
      rule.customDigitPositions,
    );
  }

  return widths.map((digits) => {
    const range = rangeForDigitInGroups(digits, match.groups);
    return { digits, min: range.min, max: range.max };
  });
}

function validateRunningTotal(
  rows: string[],
  rule: InterpretedSectionRules,
): string[] {
  const errors: string[] = [];
  const parsed = rows.map(parseMentalValue);
  if (parsed.some((p) => p === null)) return errors;

  let running = parsed[0]!.op === "start" ? parsed[0]!.value : parsed[0]!.value;
  if (!rule.zeroAllowed && running === 0) errors.push("Zero not allowed at row 1");
  if (!rule.negativeAllowed && running < 0) errors.push("Negative intermediate result at row 1");

  for (let i = 1; i < parsed.length; i++) {
    const entry = parsed[i]!;
    if (entry.op === "-") running -= entry.value;
    else running += entry.value;

    if (!rule.zeroAllowed && running === 0) {
      errors.push(`Zero intermediate result after row ${i + 1}`);
    }
    if (!rule.negativeAllowed && running < 0) {
      errors.push(`Negative intermediate result after row ${i + 1}`);
    }
    if (running < rule.minAnswer || running > rule.maxAnswer) {
      errors.push(`Intermediate total ${running} outside answer range after row ${i + 1}`);
    }
  }

  return errors;
}

function validateMentalRows(
  rows: string[],
  rule: InterpretedSectionRules,
): QuestionValidationResult {
  const errors: string[] = [];

  if (rows.length !== rule.rowsPerQuestion) {
    errors.push(`Expected ${rule.rowsPerQuestion} rows, got ${rows.length}`);
  }

  const parsed = rows.map(parseMentalValue);
  if (parsed.some((p) => p === null)) {
    errors.push("Invalid mental arithmetic row format");
    return { valid: false, errors };
  }

  const widths = parsed.map((entry) => digitCount(entry!.value));
  const compositionMatch = matchesAnyCompositionPattern(rule.digitComposition, widths);
  if (!compositionMatch.valid) {
    errors.push("Digit composition does not match any allowed pattern");
  }

  const rowSpecs = getRowDigitSpecsForValidation(rows, rule);

  parsed.forEach((entry, index) => {
    if (!entry) return;
    const spec = rowSpecs[index] ?? { digits: 1, min: rule.minRange, max: rule.maxRange };

    if (!rule.zeroAllowed && entry.value === 0) {
      errors.push(`Zero not allowed at row ${index + 1}`);
    }

    if (digitCount(entry.value) !== spec.digits) {
      errors.push(`Row ${index + 1} must be exactly ${spec.digits} digit(s), got ${digitCount(entry.value)}`);
    }

    if (entry.value < spec.min || entry.value > spec.max) {
      errors.push(`Row ${index + 1} value ${entry.value} outside ${spec.min}-${spec.max}`);
    }

    if (index === 0) {
      if (rule.firstNumberSign === "Positive" && entry.value < 0) {
        errors.push("First number must be positive");
      }
      if (rule.firstNumberSign === "Negative" && entry.value > 0) {
        errors.push("First number must be negative");
      }
    } else {
      if (entry.op === "-" && !rule.ops.includes("-")) {
        errors.push("Subtraction not allowed in this section");
      }
      if (entry.op === "+" && !rule.ops.includes("+")) {
        errors.push("Addition not allowed in this section");
      }
      if (index > 0 && rule.followingNumbersSign === "Negative Only" && entry.op !== "-") {
        errors.push("Following numbers must be negative only");
      }
    }
  });

  errors.push(...validateRunningTotal(rows, rule));

  return { valid: errors.length === 0, errors };
}

function validateMultiplicationRows(
  rows: string[],
  rule: InterpretedSectionRules,
): QuestionValidationResult {
  const errors: string[] = [];
  if (rows.length !== 1) {
    errors.push("Multiplication question must have exactly one row");
  }
  const match = rows[0]?.trim().match(/^(\d+)\s*[×x*]\s*(\d+)$/i);
  if (!match) {
    errors.push("Invalid multiplication format");
    return { valid: false, errors };
  }
  const first = Number(match[1]);
  const second = Number(match[2]);
  if (first < rule.minFirstOperand || first > rule.maxFirstOperand) {
    errors.push(`Multiplicand ${first} outside ${rule.minFirstOperand}-${rule.maxFirstOperand}`);
  }
  if (second < rule.minSecondOperand || second > rule.maxSecondOperand) {
    errors.push(`Multiplier ${second} outside ${rule.minSecondOperand}-${rule.maxSecondOperand}`);
  }
  const firstDigits = digitsFromLabel(rule.firstOperandDigits);
  const secondDigits = digitsFromLabel(rule.secondOperandDigits);
  if (firstDigits && digitCount(first) !== firstDigits) {
    errors.push("Multiplicand digit count invalid");
  }
  if (secondDigits && digitCount(second) !== secondDigits) {
    errors.push("Multiplier digit count invalid");
  }
  return { valid: errors.length === 0, errors };
}

function validateDivisionRows(
  rows: string[],
  rule: InterpretedSectionRules,
): QuestionValidationResult {
  const errors: string[] = [];
  if (rows.length !== 1) {
    errors.push("Division question must have exactly one row");
  }
  const match = rows[0]?.trim().match(/^(\d+)\s*[÷/]\s*(\d+)$/i);
  if (!match) {
    errors.push("Invalid division format");
    return { valid: false, errors };
  }
  const dividend = Number(match[1]);
  const divisor = Number(match[2]);
  if (divisor === 0) errors.push("Divisor cannot be zero");
  if (dividend < rule.minDividend || dividend > rule.maxDividend) {
    errors.push(`Dividend ${dividend} outside ${rule.minDividend}-${rule.maxDividend}`);
  }
  if (divisor < rule.minDivisor || divisor > rule.maxDivisor) {
    errors.push(`Divisor ${divisor} outside ${rule.minDivisor}-${rule.maxDivisor}`);
  }
  const dividendDigits = digitsFromLabel(rule.dividendDigits);
  const divisorDigits = digitsFromLabel(rule.divisorDigits);
  if (dividendDigits && digitCount(dividend) !== dividendDigits) {
    errors.push("Dividend digit count invalid");
  }
  if (divisorDigits && digitCount(divisor) !== divisorDigits) {
    errors.push("Divisor digit count invalid");
  }
  if (rule.remainderExactOnly && dividend % divisor !== 0) {
    errors.push("Exact division required");
  }
  return { valid: errors.length === 0, errors };
}

export function validateQuestionRows(
  rows: string[],
  rule: InterpretedSectionRules,
): QuestionValidationResult {
  let structural: QuestionValidationResult;
  if (rule.type === "Multiplication") {
    structural = validateMultiplicationRows(rows, rule);
  } else if (rule.type === "Division") {
    structural = validateDivisionRows(rows, rule);
  } else {
    structural = validateMentalRows(rows, rule);
  }
  if (!structural.valid) return structural;

  const answer = calculateAnswerFromRows(rows);
  const errors = [...structural.errors];

  if (!Number.isFinite(answer)) {
    errors.push("Answer could not be calculated");
  } else if (rule.type === "Mental/Zhusuan") {
    if (answer < rule.minAnswer || answer > rule.maxAnswer) {
      errors.push(`Answer ${answer} outside ${rule.minAnswer}-${rule.maxAnswer}`);
    }
    if (!rule.negativeAllowed && answer < 0) {
      errors.push("Negative final answer not allowed");
    }
    if (!rule.zeroAllowed && answer === 0) {
      errors.push("Zero final answer not allowed");
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateGeneratedPaper(
  questions: GeneratedPaperQuestion[],
  rules: PaperRulesConfig,
  ruleVersion: number,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const sectionRules = new Map<string, InterpretedSectionRules>();

  for (const question of questions) {
    const key = `${question.sectionId}:${question.sectionName}`;
    if (!sectionRules.has(key)) {
      const section = (rules.sections ?? []).find((s) => s.id === question.sectionId);
      if (section) {
        sectionRules.set(key, interpretSectionRules(section, rules));
      }
    }
    const interpreted = sectionRules.get(key);
    if (!interpreted) {
      errors.push(`Missing rules for section ${question.sectionName}`);
      continue;
    }

    const validation = validateQuestionRows(question.rows, interpreted);
    if (!validation.valid) {
      errors.push(`Section ${question.sectionName} Q${question.qNo}: ${validation.errors[0]}`);
    }
    if (question.answer !== calculateAnswerFromRows(question.rows)) {
      errors.push(`Section ${question.sectionName} Q${question.qNo}: answer mismatch`);
    }
    if (question.validation.ruleVersion !== ruleVersion) {
      errors.push(`Section ${question.sectionName} Q${question.qNo}: rule version mismatch`);
    }
  }

  return { valid: errors.length === 0, errors };
}
