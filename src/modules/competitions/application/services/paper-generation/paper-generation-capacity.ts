import {
  defaultRangeForDigits,
  normalizePatternGroups,
  normalizeCompositionPatterns,
} from "./paper-digit-composition";
import type { DigitCompositionGroup } from "../../dtos/paper-rules.dto";
import type { DigitComposition, PaperRulesConfig, PaperSectionRule } from "../../dtos/paper-rules.dto";
import { normalizePaperRulesFromSharedSections } from "./paper-question-papers";
import { InterpretedSectionRules } from "./paper-generation.types";
import { interpretSectionRules } from "./paper-rule-interpreter";

export interface SectionCapacityEstimate {
  maxUnique: number | null;
  explanation: string;
}

function countValuesInDigitRange(digits: number, min: number, max: number): number {
  const widthMin = Math.pow(10, digits - 1);
  const widthMax = Math.pow(10, digits) - 1;
  const low = Math.max(min, widthMin);
  const high = Math.min(max, widthMax);
  if (high < low) return 0;
  return high - low + 1;
}

function activeGroups(groups: DigitCompositionGroup[] | undefined): DigitCompositionGroup[] {
  return normalizePatternGroups(groups).filter((group) => group.count > 0);
}

function formatCompositionExplanation(groups: DigitCompositionGroup[]): string {
  return `fixed composition (${groups.map((g) => `${g.count}×${g.digits}D`).join(", ")})`;
}

/** Digit-space upper bound for a fixed row multiset (mixed / model / custom). */
function estimateCompositionGroupsCapacity(
  groups: DigitCompositionGroup[] | undefined,
  rows: number,
  digitPositionPattern: string,
): SectionCapacityEstimate | null {
  const normalized = activeGroups(groups);
  const totalRows = normalized.reduce((sum, group) => sum + group.count, 0);
  if (totalRows !== rows) return null;
  if (normalized.length === 0) {
    return { maxUnique: 0, explanation: "no digit groups configured" };
  }

  if (digitPositionPattern === "random" && normalized.length > 1) {
    return {
      maxUnique: null,
      explanation: "mixed digit positions with random shuffle",
    };
  }

  let combinations = 1;
  for (const group of normalized) {
    const perValue = countValuesInDigitRange(group.digits, group.min, group.max);
    if (perValue <= 0) {
      return {
        maxUnique: 0,
        explanation: `invalid ${group.digits}-digit range (${group.min}–${group.max})`,
      };
    }
    combinations *= Math.pow(perValue, group.count);
  }

  return {
    maxUnique: combinations,
    explanation: formatCompositionExplanation(normalized),
  };
}

function estimateUniformMentalCapacity(rule: InterpretedSectionRules): SectionCapacityEstimate | null {
  const composition = rule.digitComposition;
  const mode = composition.mode ?? "uniform";

  if (mode !== "uniform") return null;

  const digitType = composition.uniformDigitType ?? composition.groups?.[0]?.digits ?? 1;
  const group = composition.groups?.find((g) => g.digits === digitType) ?? composition.groups?.[0];
  const range = defaultRangeForDigits(digitType);
  const minParsed = Number(group?.min);
  const maxParsed = Number(group?.max);
  const min = Number.isFinite(minParsed) && minParsed > 0 ? minParsed : range.min;
  const max = Number.isFinite(maxParsed) && maxParsed > 0 ? maxParsed : range.max;
  const perRowValues = countValuesInDigitRange(digitType, min, max);

  if (rule.rowsPerQuestion === 1) {
    return {
      maxUnique: perRowValues,
      explanation: `${rule.rowsPerQuestion} row × ${digitType}-digit numbers (${min}–${max})`,
    };
  }

  if (rule.ops.length === 1 && rule.ops[0] === "+" && !rule.negativeAllowed) {
    const minSum = rule.rowsPerQuestion * Math.max(min, 1);
    const maxSum = rule.rowsPerQuestion * max;
    const answerSpan = Math.max(0, Math.min(maxSum, rule.maxAnswer) - Math.max(minSum, rule.minAnswer) + 1);
    return {
      maxUnique: answerSpan > 0 ? answerSpan : null,
      explanation: `${rule.rowsPerQuestion} rows of addition (approximate answer range ${minSum}–${maxSum})`,
    };
  }

  return null;
}

function estimateModelPatternCapacity(rule: InterpretedSectionRules): SectionCapacityEstimate | null {
  const composition = rule.digitComposition;
  if (composition.mode !== "model") return null;

  const patterns = normalizeCompositionPatterns(composition);
  if (patterns.length !== 1) return null;

  return estimateCompositionGroupsCapacity(
    patterns[0].groups,
    rule.rowsPerQuestion,
    rule.digitPositionPattern,
  );
}

function estimateMixedCompositionCapacity(rule: InterpretedSectionRules): SectionCapacityEstimate | null {
  const composition = rule.digitComposition;
  const mode = composition.mode ?? "uniform";

  if (mode === "mixed") {
    return estimateCompositionGroupsCapacity(
      composition.groups,
      rule.rowsPerQuestion,
      rule.digitPositionPattern,
    );
  }

  if (mode === "custom") {
    const rowDigits = composition.customRowDigits ?? [];
    if (rowDigits.length !== rule.rowsPerQuestion) return null;

    const counts = new Map<number, number>();
    for (const digits of rowDigits) {
      counts.set(digits, (counts.get(digits) ?? 0) + 1);
    }
    const groups = [...counts.entries()].map(([digits, count]) => {
      const range = defaultRangeForDigits(digits);
      const fromSaved = composition.groups?.find((g) => g.digits === digits && g.count > 0);
      const minParsed = Number(fromSaved?.min);
      const maxParsed = Number(fromSaved?.max);
      return {
        digits,
        count,
        min: Number.isFinite(minParsed) && minParsed > 0 ? minParsed : range.min,
        max: Number.isFinite(maxParsed) && maxParsed > 0 ? maxParsed : range.max,
      };
    });

    return estimateCompositionGroupsCapacity(
      groups,
      rule.rowsPerQuestion,
      rule.digitPositionPattern,
    );
  }

  return null;
}

function countOperandSpan(min: number, max: number, digitLabel: string): number | null {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return 0;
  const digits = Number(digitLabel.match(/(\d+)/)?.[1] ?? 0);
  if (digits > 0) {
    const widthSpan = countValuesInDigitRange(digits, min, max);
    if (widthSpan > 0) return widthSpan;
    // Saved min/max may disagree with digit label — fall back to raw range count.
    if (max >= min) return max - min + 1;
    return 0;
  }
  return max - min + 1;
}

export function estimateSectionUniqueCapacity(rule: InterpretedSectionRules): SectionCapacityEstimate {
  if (rule.type === "Multiplication") {
    const firstSpan = countOperandSpan(
      rule.minFirstOperand,
      rule.maxFirstOperand,
      rule.firstOperandDigits,
    );
    const secondSpan = countOperandSpan(
      rule.minSecondOperand,
      rule.maxSecondOperand,
      rule.secondOperandDigits,
    );
    if (firstSpan === 0 || secondSpan === 0) {
      return {
        maxUnique: 0,
        explanation: "multiplication operand ranges are invalid or empty",
      };
    }
    return {
      maxUnique: firstSpan * secondSpan,
      explanation: "multiplication operand combinations",
    };
  }

  if (rule.type === "Division") {
    return {
      maxUnique: null,
      explanation: "division with exact-quotient constraint",
    };
  }

  const model = estimateModelPatternCapacity(rule);
  if (model) return model;

  const mixed = estimateMixedCompositionCapacity(rule);
  if (mixed) return mixed;

  const uniform = estimateUniformMentalCapacity(rule);
  if (uniform) return uniform;

  return {
    maxUnique: null,
    explanation: "rule complexity exceeds quick estimate",
  };
}

export function hasProvenInsufficientCapacity(
  estimate: SectionCapacityEstimate,
  target: number,
): boolean {
  return estimate.maxUnique !== null && estimate.maxUnique < target;
}

export function buildCapacityFailureReason(
  rule: InterpretedSectionRules,
  target: number,
  estimate: SectionCapacityEstimate,
): string {
  if (estimate.maxUnique === null) {
    return `Could not generate ${target} unique questions for section ${rule.sectionName} with duplicates disabled. Try increasing rows, widening ranges, or enabling Allow Duplicates.`;
  }

  if (estimate.maxUnique >= target) {
    return `Could not generate ${target} valid questions after exhausting the search space (${estimate.explanation}; estimated capacity ~${estimate.maxUnique} unique). Try relaxing answer bounds or operation constraints.`;
  }

  return `Section ${rule.sectionName} requires ${target} unique questions but rules allow at most ${estimate.maxUnique} (${estimate.explanation} with duplicates disabled). Increase rows, widen number ranges, reduce question count, or enable Allow Duplicates.`;
}

function effectiveRows(section: PaperSectionRule): number {
  if (section.type !== "Mental/Zhusuan") return 1;
  return Number(section.modelRows ?? section.rows) || 1;
}

function resolveSavedComposition(section: PaperSectionRule): DigitComposition | undefined {
  return section.modelDigitComposition ?? section.digitComposition;
}

function bumpUniformCompositionRows(composition: DigitComposition, newRows: number): DigitComposition {
  const digitType = composition.uniformDigitType ?? composition.groups?.[0]?.digits ?? 1;
  const range = defaultRangeForDigits(digitType);
  const minParsed = Number(composition.groups?.[0]?.min);
  const maxParsed = Number(composition.groups?.[0]?.max);
  const min = Number.isFinite(minParsed) && minParsed > 0 ? minParsed : range.min;
  const max = Number.isFinite(maxParsed) && maxParsed > 0 ? maxParsed : range.max;
  const groups = [{ digits: digitType, count: newRows, min, max }];
  return {
    ...composition,
    mode: "uniform",
    uniformDigitType: digitType,
    groups,
    modelGroups: groups.map((g) => ({ ...g })),
  };
}

/** Increase row count for uniform mental sections while preserving saved digit type and ranges. */
function bumpUniformSectionRows(section: PaperSectionRule, newRows: number): PaperSectionRule {
  const composition = bumpUniformCompositionRows(resolveSavedComposition(section) ?? { mode: "uniform" }, newRows);
  return {
    ...section,
    rows: newRows,
    modelRows: newRows,
    digitComposition: composition,
    modelDigitComposition: composition,
    numType: `${composition.uniformDigitType ?? 1} Digit`,
    minRange: composition.groups?.[0]?.min,
    maxRange: composition.groups?.[0]?.max,
  };
}

function withBothAddSubOps(section: PaperSectionRule): PaperSectionRule {
  if (section.ops?.includes("+") && section.ops?.includes("-")) return section;
  return {
    ...section,
    ops: ["+", "-"],
    opPattern: section.opPattern === "Model Paper Pattern" ? section.opPattern : "Random",
  };
}

export function sectionNeedsGenerationRepair(section: PaperSectionRule, rules: PaperRulesConfig): boolean {
  if (rules.allowDuplicates) return false;
  const interpreted = interpretSectionRules(section, rules);
  const capacity = estimateSectionUniqueCapacity(interpreted);
  return hasProvenInsufficientCapacity(capacity, interpreted.questionCount);
}

/** Non-destructive repair: adjust rows/ops only from saved composition — never inject section-name templates. */
export function repairSectionRuleForGeneration(
  section: PaperSectionRule,
  rules: PaperRulesConfig,
): PaperSectionRule {
  if (!sectionNeedsGenerationRepair(section, rules)) return section;
  if (section.type !== "Mental/Zhusuan") return section;

  const composition = resolveSavedComposition(section);
  const mode = composition?.mode ?? "uniform";
  const currentRows = effectiveRows(section);

  if (mode === "uniform") {
    for (let rows = currentRows + 1; rows <= Math.max(currentRows + 4, 6); rows++) {
      const candidate = bumpUniformSectionRows(section, rows);
      if (!sectionNeedsGenerationRepair(candidate, rules)) {
        return candidate;
      }
    }
  }

  const withOps = withBothAddSubOps(section);
  if (withOps !== section && !sectionNeedsGenerationRepair(withOps, rules)) {
    return withOps;
  }

  if (mode === "uniform") {
    for (let rows = currentRows + 1; rows <= Math.max(currentRows + 4, 6); rows++) {
      const candidate = withBothAddSubOps(bumpUniformSectionRows(section, rows));
      if (!sectionNeedsGenerationRepair(candidate, rules)) {
        return candidate;
      }
    }
  }

  return section;
}

export function repairPaperRulesForGeneration(rules: PaperRulesConfig): PaperRulesConfig {
  const normalized = normalizePaperRulesFromSharedSections(rules);
  const repairSections = (sections: PaperSectionRule[] | undefined) =>
    (sections ?? []).map((section) => repairSectionRuleForGeneration(section, normalized));

  const sharedSections = repairSections(normalized.sections);
  const questionPapers = (normalized.questionPapers ?? []).map((paper) => ({
    ...paper,
    sections: sharedSections.map((section) => {
      const existing = paper.sections?.find((item) => item.name === section.name);
      return {
        ...section,
        id: existing?.id ?? `${paper.id}-${section.name}`,
      };
    }),
  }));

  return {
    ...normalized,
    sections: sharedSections,
    questionPapers,
  };
}
