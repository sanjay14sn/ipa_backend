import { calculateAnswerFromRows } from "../../src/modules/competitions/application/services/paper-generation/paper-answer-calculator";
import { generateQuestionsFromPaperRules } from "../../src/modules/competitions/application/services/paper-generation/paper-generation.orchestrator";
import {
  repairPaperRulesForGeneration,
  sectionNeedsGenerationRepair,
  estimateSectionUniqueCapacity,
  hasProvenInsufficientCapacity,
} from "../../src/modules/competitions/application/services/paper-generation/paper-generation-capacity";
import {
  validateGeneratedPaper,
  validateQuestionRows,
} from "../../src/modules/competitions/application/services/paper-generation/paper-question-validator";
import { interpretSectionRules } from "../../src/modules/competitions/application/services/paper-generation/paper-rule-interpreter";
import { generateMentalCandidate, buildOperationSequence } from "../../src/modules/competitions/application/services/paper-generation/paper-section-engines";
import { digitCount } from "../../src/modules/competitions/application/services/paper-generation/paper-generation.types";
import type { PaperRulesConfig, PaperSectionRule } from "../../src/modules/competitions/application/dtos/paper-rules.dto";

describe("paper generation pipeline", () => {
  const sampleRules: PaperRulesConfig = {
    ruleVersion: 7,
    negativeAllowed: "Not Allowed",
    zeroAllowed: "Not Allowed",
    minAnswer: 0,
    maxAnswer: 100,
    allowDuplicates: false,
    sections: [
      {
        id: "1",
        name: "A",
        type: "Mental/Zhusuan",
        questions: 5,
        rows: 3,
        time: "1.25",
        ops: ["+"],
        numType: "1 Digit",
        minRange: 1,
        maxRange: 9,
        startWith: "Positive",
        firstOperandDigits: "2 digit",
        secondOperandDigits: "1 digit",
        minFirstOperand: "",
        maxFirstOperand: "",
        minSecondOperand: "",
        maxSecondOperand: "",
        dividendDigits: "3 digit",
        divisorDigits: "1 digit",
        minDividend: "",
        maxDividend: "",
        minDivisor: "",
        maxDivisor: "",
        remainderRule: "Exact division only",
        opPattern: "Random",
        customPattern: "+",
        firstNumberSign: "Positive",
        followingNumbersSign: "Positive Only",
        negFreq: "Model Pattern",
        ruleSource: "model",
        modelQuestions: 5,
        modelRows: 3,
        modelTime: "1.25",
      },
      {
        id: "3",
        name: "C",
        type: "Multiplication",
        questions: 5,
        rows: 1,
        time: "1.25",
        ops: ["*"],
        numType: "Mixed",
        minRange: 10,
        maxRange: 99,
        startWith: "Positive",
        firstOperandDigits: "2 digit",
        secondOperandDigits: "1 digit",
        minFirstOperand: "10",
        maxFirstOperand: "99",
        minSecondOperand: "2",
        maxSecondOperand: "9",
        dividendDigits: "3 digit",
        divisorDigits: "1 digit",
        minDividend: "",
        maxDividend: "",
        minDivisor: "",
        maxDivisor: "",
        remainderRule: "Exact division only",
        opPattern: "Random",
        customPattern: "*",
        firstNumberSign: "Positive",
        followingNumbersSign: "Positive Only",
        negFreq: "Model Pattern",
        ruleSource: "model",
        modelQuestions: 5,
        modelRows: 1,
        modelTime: "1.25",
      },
    ],
  };

  it("generates validated section questions with backend-computed answers", () => {
    const result = generateQuestionsFromPaperRules(sampleRules, 7);

    expect(result.complete).toBe(true);
    expect(result.total).toBe(10);
    expect(result.failures).toEqual([]);
    expect(result.auditErrors).toEqual([]);
    expect(Object.keys(result.questionPapers)).toEqual(["Question Paper 1"]);
    expect(Object.keys(result.sections)).toEqual(["Question Paper 1 · Section A", "Question Paper 1 · Section C"]);

    for (const [setName, questions] of Object.entries(result.sections)) {
      expect(questions).toHaveLength(5);
      expect(questions[0].questionPaperName).toBe("Question Paper 1");
      const section = sampleRules.sections!.find((s) => setName.includes(s.name))!;
      const interpreted = interpretSectionRules(section, sampleRules);
      for (const q of questions) {
        expect(q.validation.valid).toBe(true);
        expect(q.validation.ruleVersion).toBe(7);
        expect(q.answer).toBe(calculateAnswerFromRows(q.rows));
        expect(validateQuestionRows(q.rows, interpreted).valid).toBe(true);
      }
    }
  });

  it("generates only the requested section when filtered", () => {
    const result = generateQuestionsFromPaperRules(sampleRules, 7, {
      questionPaperName: "Question Paper 1",
      sectionName: "A",
    });

    expect(result.complete).toBe(true);
    expect(result.total).toBe(5);
    expect(Object.keys(result.questionPapers)).toEqual(["Question Paper 1"]);
    expect(Object.keys(result.questionPapers["Question Paper 1"].sections)).toEqual(["Section A"]);
  });

  it("generates only the requested question paper when filtered", () => {
    const multiPaperRules: PaperRulesConfig = {
      ...sampleRules,
      questionPapers: [
        {
          id: "1",
          name: "Question Paper 1",
          sections: sampleRules.sections!,
        },
        {
          id: "2",
          name: "Question Paper 2",
          sections: sampleRules.sections!.map((section) => ({
            ...section,
            id: `${section.id}-copy`,
            questions: 3,
            modelQuestions: 3,
          })),
        },
      ],
    };

    const result = generateQuestionsFromPaperRules(multiPaperRules, 7, {
      questionPaperName: "Question Paper 2",
    });

    expect(result.complete).toBe(true);
    expect(result.total).toBe(10);
    expect(Object.keys(result.questionPapers)).toEqual(["Question Paper 2"]);
  });

  it("generates Paper A Section C mixed digit composition with correct row widths", () => {
    const sectionCRules: PaperRulesConfig = {
      ruleVersion: 5,
      negativeAllowed: "Not Allowed",
      zeroAllowed: "Not Allowed",
      minAnswer: 0,
      maxAnswer: 999,
      allowDuplicates: false,
      sections: [
        {
          id: "3",
          name: "C",
          type: "Mental/Zhusuan",
          questions: 25,
          rows: 4,
          time: "1.25",
          ops: ["+", "-"],
          numType: "Model Patterns",
          minRange: 1,
          maxRange: 9,
          startWith: "Positive",
          firstOperandDigits: "2 digit",
          secondOperandDigits: "1 digit",
          minFirstOperand: "",
          maxFirstOperand: "",
          minSecondOperand: "",
          maxSecondOperand: "",
          dividendDigits: "3 digit",
          divisorDigits: "1 digit",
          minDividend: "",
          maxDividend: "",
          minDivisor: "",
          maxDivisor: "",
          remainderRule: "Exact division only",
          opPattern: "Model Paper Pattern" as const,
          customPattern: "+ - + -",
          firstNumberSign: "Positive",
          followingNumbersSign: "Positive Only",
          negFreq: "Model Pattern",
          ruleSource: "model",
          modelQuestions: 25,
          modelRows: 4,
          modelTime: "1.25",
          modelDigitComposition: {
            mode: "model",
            patternSelection: "model",
            patterns: [
              {
                id: "pattern-1",
                name: "Pattern 1",
                groups: [
                  { digits: 1, count: 3, min: 1, max: 9 },
                  { digits: 2, count: 1, min: 0, max: 0 },
                ],
              },
            ],
          },
          modelDigitPositionPattern: "random",
          modelOperationPattern: "model",
          modelCustomOperationPattern: "+ - + -",
        },
      ],
    };

    const result = generateQuestionsFromPaperRules(sectionCRules, 5, {
      questionPaperName: "Question Paper 1",
    });

    expect(result.complete).toBe(true);
    expect(result.total).toBe(25);
    const sectionQuestions = result.sections["Question Paper 1 · Section C"];
    expect(sectionQuestions).toHaveLength(25);

    const interpreted = interpretSectionRules(sectionCRules.sections![0], sectionCRules);
    const twoDigitPositions = new Set<number>();

    for (const question of sectionQuestions) {
      expect(question.rows).toHaveLength(4);
      const widths = question.rows.map((row) => {
        const trimmed = row.trim();
        const num = Number(trimmed.startsWith("+") || trimmed.startsWith("-") ? trimmed.slice(1) : trimmed);
        return digitCount(num);
      });
      expect(widths.filter((w) => w === 1)).toHaveLength(3);
      expect(widths.filter((w) => w === 2)).toHaveLength(1);
      widths.forEach((width, index) => {
        if (width === 2) twoDigitPositions.add(index);
      });
      expect(validateQuestionRows(question.rows, interpreted).valid).toBe(true);
    }

    expect(twoDigitPositions.size).toBeGreaterThan(1);
    expect(validateGeneratedPaper(sectionQuestions, sectionCRules, 5).valid).toBe(true);
  });

  it("rejects mental candidates with invalid digit width or negative intermediate totals", () => {
    const sectionRule = {
      id: "3",
      name: "C",
      type: "Mental/Zhusuan" as const,
      questions: 5,
      rows: 4,
      time: "1.25",
      ops: ["+", "-"],
      numType: "Model Patterns",
      minRange: 1,
      maxRange: 9,
      startWith: "Positive",
      firstOperandDigits: "2 digit",
      secondOperandDigits: "1 digit",
      minFirstOperand: "",
      maxFirstOperand: "",
      minSecondOperand: "",
      maxSecondOperand: "",
      dividendDigits: "3 digit",
      divisorDigits: "1 digit",
      minDividend: "",
      maxDividend: "",
      minDivisor: "",
      maxDivisor: "",
      remainderRule: "Exact division only",
      opPattern: "Model Paper Pattern" as const,
      customPattern: "+ - + -",
      firstNumberSign: "Positive",
      followingNumbersSign: "Positive Only",
      negFreq: "Model Pattern",
      ruleSource: "model" as const,
      modelQuestions: 5,
      modelRows: 4,
      modelTime: "1.25",
      modelDigitComposition: {
        mode: "model" as const,
        patternSelection: "model" as const,
        patterns: [
          {
            id: "pattern-1",
            name: "Pattern 1",
            groups: [
              { digits: 1, count: 3, min: 1, max: 9 },
              { digits: 2, count: 1, min: 10, max: 99 },
            ],
          },
        ],
      },
      modelDigitPositionPattern: "fixed" as const,
      fixedDigitPositions: [1, 1, 2, 1],
      modelOperationPattern: "model" as const,
      modelCustomOperationPattern: "+ - + -",
    } satisfies PaperSectionRule;
    const rules: PaperRulesConfig = {
      negativeAllowed: "Not Allowed",
      zeroAllowed: "Not Allowed",
      minAnswer: 0,
      maxAnswer: 999,
      allowDuplicates: false,
      sections: [sectionRule],
    };
    const interpreted = interpretSectionRules(sectionRule, rules);

    const invalidWidth = validateQuestionRows(["1", "+2", "+3", "+10"], interpreted);
    expect(invalidWidth.valid).toBe(false);

    const negativeIntermediate = validateQuestionRows(["5", "-9"], {
      ...interpreted,
      rowsPerQuestion: 2,
    });
    expect(negativeIntermediate.valid).toBe(false);
  });

  it("generates unique mental candidates for mixed composition sections", () => {
    const interpreted = interpretSectionRules(
      {
        id: "3",
        name: "C",
        type: "Mental/Zhusuan",
        questions: 5,
        rows: 4,
        ops: ["+", "-"],
        numType: "Model Patterns",
        minRange: 1,
        maxRange: 9,
        ruleSource: "model",
        modelQuestions: 5,
        modelRows: 4,
        modelDigitComposition: {
          mode: "model",
          patterns: [
            {
              id: "pattern-1",
              name: "Pattern 1",
              groups: [
                { digits: 1, count: 3, min: 1, max: 9 },
                { digits: 2, count: 1, min: 10, max: 99 },
              ],
            },
          ],
        },
        modelDigitPositionPattern: "random",
      } as any,
      {
        negativeAllowed: "Not Allowed",
        zeroAllowed: "Not Allowed",
        minAnswer: 0,
        maxAnswer: 999,
        allowDuplicates: false,
      },
    );

    const signatures = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const rows = generateMentalCandidate(interpreted);
      expect(validateQuestionRows(rows, interpreted).valid).toBe(true);
      signatures.add(rows.join("|"));
    }
    expect(signatures.size).toBeGreaterThan(10);
  });

  it("repairs uniform single-row sections by increasing rows without injecting named templates", () => {
    const brokenRules: PaperRulesConfig = {
      negativeAllowed: "Not Allowed",
      zeroAllowed: "Not Allowed",
      minAnswer: 0,
      maxAnswer: 999,
      allowDuplicates: false,
      questionPapers: [
        {
          id: "4",
          name: "Question Paper 4",
          sections: [
            {
              id: "3",
              name: "LegacyLabelC",
              type: "Mental/Zhusuan",
              questions: 25,
              rows: 1,
              time: "1.25",
              ops: ["+"],
              numType: "1 Digit",
              minRange: 1,
              maxRange: 9,
              startWith: "Positive",
              firstOperandDigits: "2 digit",
              secondOperandDigits: "1 digit",
              minFirstOperand: "",
              maxFirstOperand: "",
              minSecondOperand: "",
              maxSecondOperand: "",
              dividendDigits: "3 digit",
              divisorDigits: "1 digit",
              minDividend: "",
              maxDividend: "",
              minDivisor: "",
              maxDivisor: "",
              remainderRule: "Exact division only",
              opPattern: "Random",
              customPattern: "+",
              firstNumberSign: "Positive",
              followingNumbersSign: "Positive Only",
              negFreq: "Model Pattern",
              ruleSource: "model",
              modelQuestions: 25,
              modelRows: 1,
              modelTime: "1.25",
              modelDigitComposition: {
                mode: "uniform",
                uniformDigitType: 1,
                groups: [{ digits: 1, count: 1, min: 1, max: 9 }],
              },
            },
          ],
        },
      ],
    };

    expect(sectionNeedsGenerationRepair(brokenRules.questionPapers![0].sections[0], brokenRules)).toBe(true);
    const repaired = repairPaperRulesForGeneration(brokenRules);
    const section = repaired.questionPapers![0].sections[0];

    expect(section.modelDigitComposition?.mode).toBe("uniform");
    expect(section.modelRows).toBeGreaterThan(1);
    expect(section.modelDigitPositionPattern).toBeUndefined();
    expect(section.modelOperationPattern).toBeUndefined();

    const result = generateQuestionsFromPaperRules(repaired, 1, {
      questionPaperName: "Question Paper 4",
    });
    expect(result.complete).toBe(true);
    expect(result.total).toBe(25);
  });

  it("repairPaperRulesForGeneration preserves saved digit position and operation patterns", () => {
    const rules: PaperRulesConfig = {
      negativeAllowed: "Allowed",
      zeroAllowed: "Not Allowed",
      minAnswer: -999,
      maxAnswer: 999,
      allowDuplicates: true,
      sections: [
        mixedCompositionMentalRule(
          {
            modelDigitPositionPattern: "random",
            modelOperationPattern: "random",
          },
          "AnySectionName",
        ),
      ],
    };

    const repaired = repairPaperRulesForGeneration(rules);
    const section = repaired.sections![0];

    expect(section.modelDigitPositionPattern).toBe("random");
    expect(section.modelOperationPattern).toBe("random");
    expect(section.modelDigitComposition?.patterns?.[0]?.groups).toEqual([
      { digits: 1, count: 3, min: 1, max: 9 },
      { digits: 2, count: 1, min: 10, max: 99 },
    ]);
  });

  it("does not report zero capacity for mixed 4x1D + 4x2D with unset digit ranges", () => {
    const rules: PaperRulesConfig = {
      negativeAllowed: "Not Allowed",
      zeroAllowed: "Not Allowed",
      minAnswer: 0,
      maxAnswer: 999,
      allowDuplicates: false,
      sections: [
        {
          id: "mixed-b",
          name: "BlockB",
          type: "Mental/Zhusuan",
          questions: 25,
          rows: 8,
          modelQuestions: 25,
          modelRows: 8,
          ops: ["+", "-"],
          ruleSource: "model",
          digitComposition: {
            mode: "mixed",
            groups: [
              { digits: 1, count: 4, min: 0, max: 0 },
              { digits: 2, count: 4, min: 0, max: 0 },
            ],
          },
          digitPositionPattern: "random",
          firstNumberSign: "Positive",
          followingNumbersSign: "Positive Only",
        } as PaperSectionRule,
      ],
    };

    const interpreted = interpretSectionRules(rules.sections![0], rules);
    const capacity = estimateSectionUniqueCapacity(interpreted);

    expect(capacity.maxUnique).not.toBe(0);
    expect(hasProvenInsufficientCapacity(capacity, 25)).toBe(false);
  });

  it("generates mixed 4x1D + 4x2D mental questions without pre-rejecting capacity", () => {
    const rules: PaperRulesConfig = {
      negativeAllowed: "Not Allowed",
      zeroAllowed: "Not Allowed",
      minAnswer: 0,
      maxAnswer: 999,
      allowDuplicates: false,
      sections: [
        {
          id: "mixed-b",
          name: "BlockB",
          type: "Mental/Zhusuan",
          questions: 25,
          rows: 8,
          modelQuestions: 25,
          modelRows: 8,
          ops: ["+", "-"],
          ruleSource: "model",
          digitComposition: {
            mode: "mixed",
            groups: [
              { digits: 1, count: 4, min: 1, max: 9 },
              { digits: 2, count: 4, min: 10, max: 99 },
            ],
          },
          digitPositionPattern: "random",
          firstNumberSign: "Positive",
          followingNumbersSign: "Positive Only",
        } as PaperSectionRule,
      ],
    };

    const result = generateQuestionsFromPaperRules(rules, 1);
    expect(result.stats.attempted).toBeGreaterThan(0);
    expect(result.complete).toBe(true);
    expect(result.total).toBe(25);
  });

  it("fails fast when single-row 1-digit section cannot reach target without duplicates", () => {
    const rules: PaperRulesConfig = {
      negativeAllowed: "Not Allowed",
      zeroAllowed: "Not Allowed",
      minAnswer: 0,
      maxAnswer: 100,
      allowDuplicates: false,
      sections: [
        {
          id: "3",
          name: "C",
          type: "Mental/Zhusuan",
          questions: 25,
          rows: 1,
          time: "1.25",
          ops: ["+"],
          numType: "1 Digit",
          minRange: 1,
          maxRange: 9,
          ruleSource: "model",
          modelQuestions: 25,
          modelRows: 1,
          modelTime: "1.25",
          modelDigitComposition: {
            mode: "uniform",
            uniformDigitType: 1,
            groups: [{ digits: 1, count: 1, min: 1, max: 9 }],
          },
          firstNumberSign: "Positive",
          followingNumbersSign: "Positive Only",
          opPattern: "Random",
          customPattern: "+",
          startWith: "Positive",
          firstOperandDigits: "2 digit",
          secondOperandDigits: "1 digit",
          minFirstOperand: "",
          maxFirstOperand: "",
          minSecondOperand: "",
          maxSecondOperand: "",
          dividendDigits: "3 digit",
          divisorDigits: "1 digit",
          minDividend: "",
          maxDividend: "",
          minDivisor: "",
          maxDivisor: "",
          remainderRule: "Exact division only",
          negFreq: "Model Pattern",
        },
      ],
    };

    const result = generateQuestionsFromPaperRules(rules, 1);
    expect(result.complete).toBe(false);
    expect(result.failures[0]?.generated).toBe(0);
    expect(result.failures[0]?.reason).toContain("at most 9");
    expect(result.stats.attempted).toBe(0);
  });

  it("lets section sign rules override global negative restriction", () => {
    const interpreted = interpretSectionRules(
      {
        ...sampleRules.sections![0],
        name: "B",
        ops: ["+", "-"],
        followingNumbersSign: "Positive / Negative",
      },
      sampleRules,
    );

    expect(interpreted.negativeAllowed).toBe(true);
  });

  it("generates subtraction with positive-only following signs when both ops enabled", () => {
    const interpreted = interpretSectionRules(
      {
        ...sampleRules.sections![0],
        ops: ["+", "-"],
        followingNumbersSign: "Positive Only",
        opPattern: "Random",
      },
      sampleRules,
    );

    let sawSubtraction = false;
    for (let i = 0; i < 50; i++) {
      const rows = generateMentalCandidate(interpreted);
      const validation = validateQuestionRows(rows, interpreted);
      expect(validation.valid).toBe(true);
      if (rows.some((row) => row.trim().startsWith("-"))) {
        sawSubtraction = true;
      }
    }
    expect(sawSubtraction).toBe(true);
  });

  it("matches question papers by name when id type differs", () => {
    const rules: PaperRulesConfig = {
      sections: sampleRules.sections,
      questionPapers: [
        {
          id: 999 as unknown as string,
          name: "testaddand sub",
          sections: sampleRules.sections ?? [],
        },
      ],
    };

    const result = generateQuestionsFromPaperRules(rules, 1, {
      questionPaperId: "999",
      questionPaperName: "testaddand sub",
    });

    expect(result.auditErrors).not.toContain("Selected question paper not found in rules");
    expect(result.total).toBeGreaterThan(0);
  });

  function mixedCompositionMentalRule(
    overrides: Partial<PaperSectionRule> = {},
    sectionName = "Block1",
  ): PaperSectionRule {
    return {
      id: "mixed-1",
      name: sectionName,
      type: "Mental/Zhusuan",
      questions: 25,
      rows: 4,
      time: "1.25",
      ops: ["+", "-"],
      numType: "Model Patterns",
      minRange: 1,
      maxRange: 99,
      startWith: "Positive",
      firstOperandDigits: "2 digit",
      secondOperandDigits: "1 digit",
      minFirstOperand: "",
      maxFirstOperand: "",
      minSecondOperand: "",
      maxSecondOperand: "",
      dividendDigits: "3 digit",
      divisorDigits: "1 digit",
      minDividend: "",
      maxDividend: "",
      minDivisor: "",
      maxDivisor: "",
      remainderRule: "Exact division only",
      opPattern: "Random",
      customPattern: "+ - + -",
      firstNumberSign: "Positive",
      followingNumbersSign: "Positive / Negative",
      negFreq: "Model Pattern",
      ruleSource: "model",
      modelQuestions: 25,
      modelRows: 4,
      modelTime: "1.25",
      modelDigitComposition: {
        mode: "model",
        patternSelection: "model",
        patterns: [
          {
            id: "pattern-1",
            name: "Pattern 1",
            groups: [
              { digits: 1, count: 3, min: 1, max: 9 },
              { digits: 2, count: 1, min: 10, max: 99 },
            ],
          },
        ],
      },
      modelDigitPositionPattern: "random",
      modelOperationPattern: "random",
      ...overrides,
    };
  }

  function opSequenceFromRows(rows: string[]): string {
    return rows
      .slice(1)
      .map((row) => (row.trim().startsWith("-") ? "-" : "+"))
      .join(" ");
  }

  it("buildOperationSequence resolves model and random modes independently", () => {
    const base = {
      ops: ["+", "-"],
      followingNumbersSign: "Positive / Negative",
    } as Parameters<typeof buildOperationSequence>[0];

    expect(
      buildOperationSequence(
        { ...base, operationPattern: "model", customOperationPattern: "+ - + -" },
        3,
      ),
    ).toEqual(["+", "-", "+"]);

    expect(
      buildOperationSequence({ ...base, operationPattern: "random" }, 3, () => 0.1),
    ).toEqual(["+", "+", "+"]);

    expect(
      buildOperationSequence({ ...base, operationPattern: "random" }, 3, () => 0.9),
    ).toEqual(["-", "-", "-"]);

    expect(
      buildOperationSequence({ ...base, ops: ["+"], operationPattern: "random" }, 3, () => 0.1),
    ).toEqual(["+", "+", "+"]);
  });

  it("randomizes digit positions and operation sequences independently for mixed composition", () => {
    const rules: PaperRulesConfig = {
      negativeAllowed: "Allowed",
      zeroAllowed: "Not Allowed",
      minAnswer: -999,
      maxAnswer: 999,
      allowDuplicates: true,
      sections: [mixedCompositionMentalRule()],
    };

    const interpreted = interpretSectionRules(rules.sections![0], rules);
    const twoDigitPositions = new Set<number>();
    const opSequences = new Set<string>();

    for (let i = 0; i < 40; i++) {
      const rows = generateMentalCandidate(interpreted);
      expect(rows).toHaveLength(4);

      const widths = rows.map((row) => {
        const trimmed = row.trim();
        const num = Number(trimmed.startsWith("+") || trimmed.startsWith("-") ? trimmed.slice(1) : trimmed);
        return digitCount(num);
      });
      expect(widths.filter((w) => w === 1)).toHaveLength(3);
      expect(widths.filter((w) => w === 2)).toHaveLength(1);
      widths.forEach((width, index) => {
        if (width === 2) twoDigitPositions.add(index);
      });

      opSequences.add(opSequenceFromRows(rows));
    }

    expect(twoDigitPositions.size).toBeGreaterThan(1);
    expect(opSequences.size).toBeGreaterThan(1);
    expect(opSequences.has("- + -")).toBe(true);
  });

  it("uses model operation sequence regardless of digit position shuffle", () => {
    const rules: PaperRulesConfig = {
      negativeAllowed: "Not Allowed",
      zeroAllowed: "Not Allowed",
      minAnswer: 0,
      maxAnswer: 999,
      allowDuplicates: true,
      sections: [
        mixedCompositionMentalRule({
          modelDigitPositionPattern: "random",
          modelOperationPattern: "model",
          modelCustomOperationPattern: "+ - + -",
          opPattern: "Model Paper Pattern",
        }),
      ],
    };

    const interpreted = interpretSectionRules(rules.sections![0], rules);
    expect(buildOperationSequence(interpreted, 3)).toEqual(["+", "-", "+"]);

    for (let i = 0; i < 20; i++) {
      const planned = buildOperationSequence(interpreted, 3);
      expect(planned).toEqual(["+", "-", "+"]);
    }
  });
});
