import type { DigitComposition, PaperRulesConfig, PaperSectionRule } from "../../dtos/paper-rules.dto";
import type {
  DigitPositionPattern,
  OperationPatternMode,
} from "./paper-digit-composition";

export type SectionType = "Mental/Zhusuan" | "Multiplication" | "Division";

export interface InterpretedSectionRules {
  sectionId: string;
  sectionName: string;
  type: SectionType;
  questionCount: number;
  rowsPerQuestion: number;
  setName: string;
  ops: string[];
  numType: string;
  minRange: number;
  maxRange: number;
  minAnswer: number;
  maxAnswer: number;
  zeroAllowed: boolean;
  negativeAllowed: boolean;
  allowDuplicates: boolean;
  firstNumberSign: PaperSectionRule["firstNumberSign"];
  followingNumbersSign: PaperSectionRule["followingNumbersSign"];
  opPattern: PaperSectionRule["opPattern"];
  minFirstOperand: number;
  maxFirstOperand: number;
  minSecondOperand: number;
  maxSecondOperand: number;
  minDividend: number;
  maxDividend: number;
  minDivisor: number;
  maxDivisor: number;
  remainderExactOnly: boolean;
  firstOperandDigits: string;
  secondOperandDigits: string;
  dividendDigits: string;
  divisorDigits: string;
  digitComposition: DigitComposition;
  digitPositionPattern: DigitPositionPattern;
  fixedDigitPositions: number[];
  customDigitPositions: number[];
  operationPattern: OperationPatternMode;
  customOperationPattern: string;
}

export interface QuestionValidationResult {
  valid: boolean;
  errors: string[];
}

export interface GeneratedPaperQuestion {
  qNo: number;
  questionPaperId: string;
  questionPaperName: string;
  sectionId: string;
  sectionName: string;
  type: SectionType;
  rows: string[];
  answer: number;
  set: string;
  validation: {
    valid: boolean;
    ruleVersion: number;
    errors?: string[];
  };
}

export interface QuestionPaperGenerationGroup {
  total: number;
  sections: Record<string, GeneratedPaperQuestion[]>;
}

export interface GenerationResult {
  mappingId?: number;
  paper?: string;
  stream?: string;
  level?: string;
  ruleVersion: number;
  total: number;
  complete: boolean;
  sections: Record<string, GeneratedPaperQuestion[]>;
  questionPapers: Record<string, QuestionPaperGenerationGroup>;
  questions: GeneratedPaperQuestion[];
  stats: {
    attempted: number;
    accepted: number;
    rejected: number;
    regenerated: number;
  };
  failures: Array<{
    sectionId: string;
    sectionName: string;
    expected: number;
    generated: number;
    reason: string;
  }>;
  auditErrors: string[];
}

export interface GenerationContext {
  rules: PaperRulesConfig;
  ruleVersion: number;
}

export function resolveSectionType(section: PaperSectionRule): SectionType {
  if (section.type === "Multiplication" || section.ops?.includes("*")) {
    return "Multiplication";
  }
  if (section.type === "Division" || section.ops?.includes("/")) {
    return "Division";
  }
  return "Mental/Zhusuan";
}

export function parseBound(value: string | number | undefined | null, fallback: number): number {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function digitsFromLabel(label: string | undefined): number | null {
  if (!label) return null;
  const match = label.match(/(\d+)/);
  return match ? Number(match[1]) : null;
}

export function randomInt(min: number, max: number): number {
  if (max < min) return min;
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function questionSignature(rows: string[]): string {
  return rows.join("|");
}

export function digitCount(value: number): number {
  return Math.abs(value).toString().length;
}

/** Sample a value with exact digit width within min/max. */
export function sampleExactDigitValue(digits: number, min: number, max: number): number {
  const rangeMin = Math.max(min, Math.pow(10, digits - 1));
  const rangeMax = Math.min(max, Math.pow(10, digits) - 1);
  if (rangeMax < rangeMin) return rangeMin;
  return randomInt(rangeMin, rangeMax);
}
