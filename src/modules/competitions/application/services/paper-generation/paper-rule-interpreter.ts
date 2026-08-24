import type { PaperRulesConfig, PaperSectionRule } from "../../dtos/paper-rules.dto";
import {
  resolveCustomOperationPattern,
  resolveDigitPositionPattern,
  resolveEffectiveDigitComposition,
  resolveOperationPattern,
} from "./paper-digit-composition";
import {
  InterpretedSectionRules,
  parseBound,
  resolveSectionType,
} from "./paper-generation.types";

function questionCount(section: PaperSectionRule): number {
  return section.ruleSource === "override"
    ? Number(section.questions) || 25
    : Number(section.modelQuestions) || Number(section.questions) || 25;
}

function rowsPerQuestion(section: PaperSectionRule): number {
  const type = resolveSectionType(section);
  if (type !== "Mental/Zhusuan") return 1;
  return section.ruleSource === "override"
    ? Number(section.rows) || 3
    : Number(section.modelRows) || Number(section.rows) || 3;
}

function sectionAllowsNegative(section: PaperSectionRule): boolean {
  const following = section.followingNumbersSign;
  if (following === "Positive / Negative" || following === "Model Paper Pattern") return true;
  if (following === "Negative Only") return true;
  if (section.firstNumberSign === "Negative") return true;
  if (section.firstNumberSign === "Either") return section.ops.includes("-");
  return section.ops.includes("-") && following !== "Positive Only";
}

function globalNegativeAllowed(rules: PaperRulesConfig): boolean {
  return rules.negativeAllowed !== "Not Allowed";
}

function globalZeroAllowed(rules: PaperRulesConfig): boolean {
  return rules.zeroAllowed === "Allowed";
}

export function interpretSectionRules(
  section: PaperSectionRule,
  rules: PaperRulesConfig,
): InterpretedSectionRules {
  const type = resolveSectionType(section);
  const sectionNegative = sectionAllowsNegative(section);
  const digitComposition = resolveEffectiveDigitComposition(section);
  const digitPositionPattern = resolveDigitPositionPattern(section);
  const operationPattern = resolveOperationPattern(section);

  const fixedDigitPositions =
    section.ruleSource === "model"
      ? section.modelFixedDigitPositions ?? section.fixedDigitPositions ?? []
      : section.fixedDigitPositions ?? [];

  return {
    sectionId: section.id,
    sectionName: section.name,
    type,
    questionCount: questionCount(section),
    rowsPerQuestion: rowsPerQuestion(section),
    setName: `Section ${section.name}`,
    ops: [...(section.ops?.length ? section.ops : type === "Multiplication" ? ["*"] : type === "Division" ? ["/"] : ["+"])],
    numType: section.numType || rules.globalNumType || "1 Digit",
    minRange: Number(section.minRange ?? rules.minVal ?? 1),
    maxRange: Number(section.maxRange ?? rules.maxVal ?? 9),
    minAnswer: rules.minAnswer ?? 0,
    maxAnswer: rules.maxAnswer ?? 9999,
    zeroAllowed: globalZeroAllowed(rules),
    negativeAllowed: sectionNegative || globalNegativeAllowed(rules),
    allowDuplicates: rules.allowDuplicates ?? false,
    firstNumberSign: section.firstNumberSign ?? "Positive",
    followingNumbersSign: section.followingNumbersSign ?? "Positive Only",
    opPattern: section.opPattern ?? "Random",
    minFirstOperand: parseBound(section.minFirstOperand ?? section.multiplication?.minFirstOperand, 10),
    maxFirstOperand: parseBound(section.maxFirstOperand ?? section.multiplication?.maxFirstOperand, 99),
    minSecondOperand: parseBound(section.minSecondOperand ?? section.multiplication?.minSecondOperand, 2),
    maxSecondOperand: parseBound(section.maxSecondOperand ?? section.multiplication?.maxSecondOperand, 9),
    minDividend: parseBound(section.minDividend ?? section.division?.minDividend ?? "100", 100),
    maxDividend: parseBound(section.maxDividend ?? section.division?.maxDividend ?? "999", 999),
    minDivisor: parseBound(section.minDivisor ?? section.division?.minDivisor ?? "2", 2),
    maxDivisor: parseBound(section.maxDivisor ?? section.division?.maxDivisor ?? "9", 9),
    remainderExactOnly:
      (section.remainderRule ?? section.division?.remainderRule ?? rules.remainderRule ?? "Exact division only")
        .toLowerCase()
        .includes("exact"),
    firstOperandDigits:
      section.multiplication?.firstOperandDigits ??
      section.firstOperandDigits ??
      rules.firstOperandDigits ??
      "2 digit",
    secondOperandDigits:
      section.multiplication?.secondOperandDigits ??
      section.secondOperandDigits ??
      rules.secondOperandDigits ??
      "1 digit",
    dividendDigits: section.division?.dividendDigits ?? section.dividendDigits ?? rules.dividendDigits ?? "3 digit",
    divisorDigits: section.division?.divisorDigits ?? section.divisorDigits ?? rules.divisorDigits ?? "1 digit",
    digitComposition,
    digitPositionPattern,
    fixedDigitPositions,
    customDigitPositions: section.customDigitPositions ?? [],
    operationPattern,
    customOperationPattern: resolveCustomOperationPattern(section),
  };
}

export function interpretAllSections(rules: PaperRulesConfig): InterpretedSectionRules[] {
  return (rules.sections ?? []).map((section) => interpretSectionRules(section, rules));
}
