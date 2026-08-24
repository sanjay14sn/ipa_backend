import type {
  CompositionPattern,
  DigitComposition,
  DigitCompositionGroup,
  PaperSectionRule,
} from "../../dtos/paper-rules.dto";

export type DigitPositionPattern = "random" | "model" | "fixed" | "custom";
export type PatternSelectionMode = "random" | "model" | "custom";
export type OperationPatternMode = "random" | "model" | "custom";

export interface RowDigitSpec {
  digits: number;
  min: number;
  max: number;
}

const DIGIT_TYPE_OPTIONS = [1, 2, 3, 4, 5] as const;

export const DEFAULT_DIGIT_RANGES: Record<number, { min: number; max: number }> = {
  1: { min: 1, max: 9 },
  2: { min: 10, max: 99 },
  3: { min: 100, max: 999 },
  4: { min: 1000, max: 9999 },
  5: { min: 10000, max: 99999 },
};

export function defaultRangeForDigits(digits: number): { min: number; max: number } {
  return DEFAULT_DIGIT_RANGES[digits] ?? DEFAULT_DIGIT_RANGES[1];
}

export function normalizePatternGroups(groups: DigitCompositionGroup[] | undefined): DigitCompositionGroup[] {
  return DIGIT_TYPE_OPTIONS.map((digits) => {
    const existing = groups?.find((g) => g.digits === digits);
    const range = defaultRangeForDigits(digits);
    const min = Number(existing?.min);
    const max = Number(existing?.max);
    return {
      digits,
      count: Number(existing?.count) || 0,
      min: Number.isFinite(min) && min > 0 ? min : range.min,
      max: Number.isFinite(max) && max > 0 ? max : range.max,
    };
  });
}

export function normalizeCompositionPattern(pattern: CompositionPattern, index: number): CompositionPattern {
  return {
    id: pattern.id || `pattern-${index + 1}`,
    name: pattern.name || `Pattern ${index + 1}`,
    groups: normalizePatternGroups(pattern.groups),
  };
}

export function normalizeCompositionPatterns(composition: DigitComposition): CompositionPattern[] {
  if (composition.patterns?.length) {
    return composition.patterns.map((p, i) => normalizeCompositionPattern(p, i));
  }
  const legacy = composition.modelGroups?.length
    ? composition.modelGroups
    : composition.groups?.length
      ? composition.groups
      : null;
  if (legacy?.length) {
    return [normalizeCompositionPattern({ id: "pattern-1", name: "Pattern 1", groups: legacy }, 0)];
  }
  return [normalizeCompositionPattern({ id: "pattern-1", name: "Pattern 1", groups: [] }, 0)];
}

function legacyNumTypeToDigitType(numType?: string): number {
  const match = numType?.match(/(\d)/);
  return match ? Number(match[1]) : 1;
}

export function inferDigitCompositionFromLegacy(section: PaperSectionRule): DigitComposition {
  const rows =
    section.ruleSource === "override"
      ? Number(section.rows) || Number(section.modelRows) || 1
      : Number(section.modelRows) || Number(section.rows) || 1;

  if (section.digitComposition) {
    return normalizeDigitComposition(section.digitComposition, rows);
  }

  const numType = section.numType ?? "1 Digit";
  if (numType.toLowerCase().includes("mixed") || numType.toLowerCase().includes("model")) {
    const groups = normalizePatternGroups([]);
    groups[0] = { ...groups[0], count: rows, min: section.minRange ?? 1, max: section.maxRange ?? 9 };
    return { mode: numType.toLowerCase().includes("model") ? "model" : "mixed", groups, patterns: [{ id: "pattern-1", name: "Pattern 1", groups }] };
  }

  const digitType = legacyNumTypeToDigitType(numType);
  const range = defaultRangeForDigits(digitType);
  const groups = [{ digits: digitType, count: rows, min: section.minRange ?? range.min, max: section.maxRange ?? range.max }];
  return {
    mode: "uniform",
    uniformDigitType: digitType,
    groups,
    modelGroups: groups.map((g) => ({ ...g })),
  };
}

export function normalizeDigitComposition(composition: DigitComposition, rows: number): DigitComposition {
  const mode = composition.mode ?? "uniform";

  if (mode === "uniform") {
    const digitType = composition.uniformDigitType ?? composition.groups?.[0]?.digits ?? 1;
    const range = defaultRangeForDigits(digitType);
    const groups = [{ digits: digitType, count: rows, min: composition.groups?.[0]?.min ?? range.min, max: composition.groups?.[0]?.max ?? range.max }];
    return { ...composition, mode: "uniform", uniformDigitType: digitType, groups, modelGroups: composition.modelGroups ?? groups };
  }

  if (mode === "custom") {
    const customRowDigits = Array.from({ length: rows }, (_, i) => composition.customRowDigits?.[i] ?? 1);
    return { ...composition, mode: "custom", customRowDigits };
  }

  if (mode === "model") {
    const patterns = normalizeCompositionPatterns(composition);
    const primary = patterns[0]?.groups ?? normalizePatternGroups([]);
    return {
      ...composition,
      mode: "model",
      patterns,
      groups: primary.map((g) => ({ ...g })),
      modelGroups: primary.map((g) => ({ ...g })),
      patternSelection: composition.patternSelection ?? "model",
    };
  }

  const groups = composition.groups?.length ? normalizePatternGroups(composition.groups) : normalizePatternGroups([]);
  return { ...composition, mode: "mixed", groups };
}

export function resolveEffectiveDigitComposition(section: PaperSectionRule): DigitComposition {
  const rows =
    section.ruleSource === "override"
      ? Number(section.rows) || Number(section.modelRows) || 1
      : Number(section.modelRows) || Number(section.rows) || 1;

  if (section.ruleSource === "model" && section.modelDigitComposition) {
    return normalizeDigitComposition(section.modelDigitComposition, rows);
  }
  if (section.digitComposition) {
    return normalizeDigitComposition(section.digitComposition, rows);
  }
  return normalizeDigitComposition(inferDigitCompositionFromLegacy(section), rows);
}

export function resolveDigitPositionPattern(section: PaperSectionRule): DigitPositionPattern {
  if (section.ruleSource === "model") {
    return (section.modelDigitPositionPattern as DigitPositionPattern) ?? (section.digitPositionPattern as DigitPositionPattern) ?? "model";
  }
  return (section.digitPositionPattern as DigitPositionPattern) ?? "random";
}

export function resolveOperationPattern(section: PaperSectionRule): OperationPatternMode {
  if (section.ruleSource === "override" && section.operationPattern) {
    return section.operationPattern as OperationPatternMode;
  }
  if (section.ruleSource === "model" && section.modelOperationPattern) {
    return section.modelOperationPattern as OperationPatternMode;
  }
  if (section.operationPattern) return section.operationPattern as OperationPatternMode;
  if (section.opPattern === "Model Paper Pattern") return "model";
  if (section.opPattern === "Custom") return "custom";
  return "random";
}

export function resolveCustomOperationPattern(section: PaperSectionRule): string {
  if (section.ruleSource === "override") {
    return section.customOperationPattern ?? section.customPattern ?? "+ - + -";
  }
  return section.modelCustomOperationPattern ?? section.customOperationPattern ?? section.customPattern ?? "+ - + -";
}

export function pickCompositionPattern(
  composition: DigitComposition,
  rng: () => number = Math.random,
): CompositionPattern {
  const patterns = normalizeCompositionPatterns(composition);
  if (patterns.length === 1) return patterns[0];

  const selection = composition.patternSelection ?? "model";
  if (selection === "custom" && composition.customPatternWeights?.length) {
    const weights = composition.customPatternWeights;
    const total = weights.reduce((sum, w) => sum + (Number(w) || 0), 0) || 100;
    let roll = rng() * total;
    for (let i = 0; i < patterns.length; i++) {
      roll -= Number(weights[i]) || 0;
      if (roll <= 0) return patterns[i];
    }
    return patterns[patterns.length - 1];
  }

  if (selection === "model") {
    const index = Math.floor(rng() * patterns.length);
    return patterns[index];
  }

  const index = Math.floor(rng() * patterns.length);
  return patterns[index];
}

function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function expandGroupCounts(groups: DigitCompositionGroup[]): number[] {
  const sorted = [...groups].sort((a, b) => b.digits - a.digits);
  const expanded: number[] = [];
  for (const group of sorted) {
    for (let i = 0; i < group.count; i++) expanded.push(group.digits);
  }
  return expanded;
}

export function buildRowDigitSpecs(
  composition: DigitComposition,
  pattern: CompositionPattern | null,
  rows: number,
  positionPattern: DigitPositionPattern,
  fixedDigitPositions: number[] | undefined,
  customDigitPositions: number[] | undefined,
  rng: () => number = Math.random,
): RowDigitSpec[] {
  const mode = composition.mode ?? "uniform";
  let digitWidths: number[] = [];

  if (mode === "uniform") {
    const d = composition.uniformDigitType ?? composition.groups?.[0]?.digits ?? 1;
    digitWidths = Array.from({ length: rows }, () => d);
  } else if (mode === "custom") {
    digitWidths = Array.from({ length: rows }, (_, i) => composition.customRowDigits?.[i] ?? 1);
  } else if (mode === "mixed") {
    digitWidths = expandGroupCounts(normalizePatternGroups(composition.groups));
  } else if (mode === "model" && pattern) {
    digitWidths = expandGroupCounts(normalizePatternGroups(pattern.groups));
  }

  if (digitWidths.length !== rows) {
    const fallbackDigit = legacyNumTypeToDigitType("1 Digit");
    digitWidths = Array.from({ length: rows }, () => fallbackDigit);
  }

  if (positionPattern === "fixed" && fixedDigitPositions?.length === rows) {
    digitWidths = [...fixedDigitPositions];
  } else if (positionPattern === "custom" && customDigitPositions?.length === rows) {
    digitWidths = [...customDigitPositions];
  } else if (positionPattern === "random") {
    digitWidths = shuffle(digitWidths, rng);
  }

  const groupLookup = normalizePatternGroups(pattern?.groups ?? composition.groups);
  return digitWidths.map((digits) => {
    const range = rangeForDigitInGroups(digits, groupLookup);
    return { digits, min: range.min, max: range.max };
  });
}

export function compositionGroupTotal(groups: DigitCompositionGroup[] | undefined): number {
  return (groups ?? []).reduce((sum, g) => sum + (Number(g.count) || 0), 0);
}

export function digitWidthMultiset(digitWidths: number[]): string {
  return [...digitWidths].sort((a, b) => a - b).join(",");
}

export function patternDigitWidths(pattern: CompositionPattern): number[] {
  return expandGroupCounts(normalizePatternGroups(pattern.groups));
}

/** Check generated row digit widths match an allowed composition pattern. */
export function matchesAnyCompositionPattern(
  composition: DigitComposition,
  rowDigitWidths: number[],
): { valid: boolean; groups?: DigitCompositionGroup[] } {
  const multiset = digitWidthMultiset(rowDigitWidths);
  const mode = composition.mode ?? "uniform";

  if (mode === "uniform") {
    const d = composition.uniformDigitType ?? composition.groups?.[0]?.digits ?? 1;
    const expected = digitWidthMultiset(Array.from({ length: rowDigitWidths.length }, () => d));
    return {
      valid: multiset === expected,
      groups: composition.groups,
    };
  }

  if (mode === "mixed") {
    const expected = digitWidthMultiset(expandGroupCounts(normalizePatternGroups(composition.groups)));
    return { valid: multiset === expected, groups: composition.groups };
  }

  if (mode === "custom") {
    const expected = digitWidthMultiset(composition.customRowDigits ?? []);
    return { valid: multiset === expected, groups: composition.groups };
  }

  const patterns = normalizeCompositionPatterns(composition);
  for (const pattern of patterns) {
    const expected = digitWidthMultiset(patternDigitWidths(pattern));
    if (multiset === expected) {
      return { valid: true, groups: pattern.groups };
    }
  }

  return { valid: false };
}

export function rangeForDigitInGroups(digits: number, groups: DigitCompositionGroup[] | undefined): { min: number; max: number } {
  const group = groups?.find((g) => g.digits === digits && g.count > 0);
  if (group) return { min: group.min, max: group.max };
  return defaultRangeForDigits(digits);
}
