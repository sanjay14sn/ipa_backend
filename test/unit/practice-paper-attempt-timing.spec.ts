import {
  parseSectionTimeToSeconds,
  resolveSectionTimeLimitSeconds,
} from "../../src/modules/competitions/application/services/practice-paper-attempt-timing";
import type { PaperSectionRule } from "../../src/modules/competitions/application/dtos/paper-rules.dto";

function section(overrides: Partial<PaperSectionRule> = {}): PaperSectionRule {
  return {
    id: "A",
    name: "A",
    type: "Mental/Zhusuan",
    questions: 10,
    rows: 5,
    time: "2",
    ops: ["+"],
    numType: "1 Digit",
    minRange: 1,
    maxRange: 9,
    startWith: "Positive",
    firstOperandDigits: "2 digit",
    secondOperandDigits: "1 digit",
    minFirstOperand: "10",
    maxFirstOperand: "99",
    minSecondOperand: "1",
    maxSecondOperand: "9",
    dividendDigits: "3 digit",
    divisorDigits: "1 digit",
    minDividend: "100",
    maxDividend: "999",
    minDivisor: "2",
    maxDivisor: "9",
    remainderRule: "Exact division only",
    opPattern: "Random",
    customPattern: "",
    firstNumberSign: "Positive",
    followingNumbersSign: "Positive Only",
    negFreq: "0%",
    ruleSource: "override",
    modelQuestions: 10,
    modelRows: 5,
    modelTime: "2",
    ...overrides,
  };
}

describe("practice-paper-attempt-timing", () => {
  it("parses section times in minutes", () => {
    expect(parseSectionTimeToSeconds("1.25")).toBe(75);
    expect(parseSectionTimeToSeconds(undefined)).toBe(75);
  });

  it("splits uniform paper time equally across sections", () => {
    const rules = { sameTime: true, paperTime: 5 };
    expect(resolveSectionTimeLimitSeconds(section(), rules, 2)).toBe(150);
    expect(resolveSectionTimeLimitSeconds(section(), rules, 1)).toBe(300);
  });

  it("uses per-section time in custom mode", () => {
    const rules = { sameTime: false, paperTime: 5 };
    expect(resolveSectionTimeLimitSeconds(section({ time: "3" }), rules, 2)).toBe(180);
  });
});
