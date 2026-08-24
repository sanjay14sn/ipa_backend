import type { PaperRulesConfig } from "../../dtos/paper-rules.dto";
import { calculateAnswerFromRows } from "./paper-answer-calculator";
import {
  GeneratedPaperQuestion,
  GenerationResult,
  InterpretedSectionRules,
  questionSignature,
} from "./paper-generation.types";
import { interpretAllSections } from "./paper-rule-interpreter";
import { generateCandidateRows } from "./paper-section-engines";
import { validateGeneratedPaper, validateQuestionRows } from "./paper-question-validator";
import { resolveQuestionPapers, filterQuestionPapersByTarget } from "./paper-question-papers";
import {
  buildCapacityFailureReason,
  estimateSectionUniqueCapacity,
  hasProvenInsufficientCapacity,
} from "./paper-generation-capacity";

const MAX_ATTEMPTS_PER_SLOT = 120;

function sectionSetLabel(questionPaperName: string, sectionName: string): string {
  return `${questionPaperName} · Section ${sectionName}`;
}

interface SectionGenerationOutcome {
  questions: GeneratedPaperQuestion[];
  complete: boolean;
  failure?: GenerationResult["failures"][number];
}

function generateSectionQuestions(
  rule: InterpretedSectionRules,
  ruleVersion: number,
  stats: GenerationResult["stats"],
  questionPaperId: string,
  questionPaperName: string,
): SectionGenerationOutcome {
  const accepted: GeneratedPaperQuestion[] = [];
  const sectionSeen = new Set<string>();
  let attempts = 0;
  const target = rule.questionCount;

  if (!rule.allowDuplicates) {
    const capacity = estimateSectionUniqueCapacity(rule);
    if (hasProvenInsufficientCapacity(capacity, target)) {
      return {
        questions: [],
        complete: false,
        failure: {
          sectionId: rule.sectionId,
          sectionName: rule.sectionName,
          expected: target,
          generated: 0,
          reason: buildCapacityFailureReason(rule, target, capacity),
        },
      };
    }
  }

  while (accepted.length < target && attempts < target * MAX_ATTEMPTS_PER_SLOT) {
    attempts += 1;
    stats.attempted += 1;

    const rows = generateCandidateRows(rule);
    const validation = validateQuestionRows(rows, rule);
    const answer = calculateAnswerFromRows(rows);
    const signature = questionSignature(rows);

    if (!validation.valid) {
      stats.rejected += 1;
      stats.regenerated += 1;
      continue;
    }

    if (!rule.allowDuplicates) {
      if (sectionSeen.has(signature)) {
        stats.rejected += 1;
        stats.regenerated += 1;
        continue;
      }
    }

    sectionSeen.add(signature);

    accepted.push({
      qNo: accepted.length + 1,
      questionPaperId,
      questionPaperName,
      sectionId: rule.sectionId,
      sectionName: rule.sectionName,
      type: rule.type,
      rows,
      answer,
      set: sectionSetLabel(questionPaperName, rule.sectionName),
      validation: {
        valid: true,
        ruleVersion,
      },
    });
    stats.accepted += 1;
  }

  if (accepted.length < target) {
    const capacity = estimateSectionUniqueCapacity(rule);
    const reason =
      !rule.allowDuplicates && capacity.maxUnique !== null && capacity.maxUnique <= accepted.length
        ? buildCapacityFailureReason(rule, target, capacity)
        : `Could not generate ${target} valid questions after ${attempts} attempts`;

    return {
      questions: accepted,
      complete: false,
      failure: {
        sectionId: rule.sectionId,
        sectionName: rule.sectionName,
        expected: target,
        generated: accepted.length,
        reason,
      },
    };
  }

  return { questions: accepted, complete: true };
}

export function generateQuestionsFromPaperRules(
  rules: PaperRulesConfig | null | undefined,
  ruleVersion = 1,
  filter?: { questionPaperId?: string; questionPaperName?: string; sectionName?: string },
): GenerationResult {
  let questionPaperConfigs = resolveQuestionPapers(rules);
  if (!questionPaperConfigs.length) {
    return {
      ruleVersion,
      total: 0,
      complete: false,
      sections: {},
      questionPapers: {},
      questions: [],
      stats: { attempted: 0, accepted: 0, rejected: 0, regenerated: 0 },
      failures: [],
      auditErrors: ["No question papers configured"],
    };
  }

  if (filter?.questionPaperId || filter?.questionPaperName) {
    questionPaperConfigs = filterQuestionPapersByTarget(questionPaperConfigs, filter);
  }

  if (!questionPaperConfigs.length) {
    return {
      ruleVersion,
      total: 0,
      complete: false,
      sections: {},
      questionPapers: {},
      questions: [],
      stats: { attempted: 0, accepted: 0, rejected: 0, regenerated: 0 },
      failures: [],
      auditErrors: ["Selected question paper not found in rules"],
    };
  }

  const stats = { attempted: 0, accepted: 0, rejected: 0, regenerated: 0 };
  const sections: Record<string, GeneratedPaperQuestion[]> = {};
  const questionPapers: GenerationResult["questionPapers"] = {};
  const questions: GeneratedPaperQuestion[] = [];
  const failures: GenerationResult["failures"] = [];
  let complete = true;

  for (const questionPaper of questionPaperConfigs) {
    const paperRules: PaperRulesConfig = {
      ...(rules ?? {}),
      sections: questionPaper.sections,
    };
    const interpreted = interpretAllSections(paperRules);
    const paperSections: Record<string, GeneratedPaperQuestion[]> = {};

    for (const sectionRule of interpreted) {
      if (filter?.sectionName && sectionRule.sectionName !== filter.sectionName.replace(/^Section\s+/i, "")) {
        continue;
      }
      const sectionKey = `Section ${sectionRule.sectionName}`;
      const outcome = generateSectionQuestions(
        sectionRule,
        ruleVersion,
        stats,
        questionPaper.id,
        questionPaper.name,
      );

      if (!outcome.complete) {
        complete = false;
        if (outcome.failure) failures.push(outcome.failure);
      }

      paperSections[sectionKey] = outcome.questions;
      sections[sectionSetLabel(questionPaper.name, sectionRule.sectionName)] = outcome.questions;
      questions.push(...outcome.questions);
    }

    questionPapers[questionPaper.name] = {
      total: Object.values(paperSections).reduce((sum, items) => sum + items.length, 0),
      sections: paperSections,
    };
  }

  const auditSections = questionPaperConfigs.flatMap((paper) => paper.sections);
  const audit =
    complete && questions.length > 0
      ? validateGeneratedPaper(
          questions,
          {
            ...(rules ?? {}),
            sections: auditSections.length ? auditSections : (rules?.sections ?? []),
          },
          ruleVersion,
        )
      : { valid: false, errors: failures.map((f) => `${f.sectionName}: ${f.reason}`) };

  if (!audit.valid) {
    complete = false;
  }

  return {
    ruleVersion,
    total: questions.length,
    complete: complete && audit.valid,
    sections,
    questionPapers,
    questions: complete && audit.valid ? questions : [],
    stats,
    failures,
    auditErrors: audit.errors,
  };
}

export function groupQuestionsBySet(
  questions: GeneratedPaperQuestion[],
): Record<string, GeneratedPaperQuestion[]> {
  return questions.reduce<Record<string, GeneratedPaperQuestion[]>>((acc, question) => {
    const key = question.set || sectionSetLabel(question.questionPaperName, question.sectionName);
    if (!acc[key]) acc[key] = [];
    acc[key].push(question);
    return acc;
  }, {});
}

export function groupQuestionsByQuestionPaper(
  questions: GeneratedPaperQuestion[],
): Record<string, Record<string, GeneratedPaperQuestion[]>> {
  return questions.reduce<Record<string, Record<string, GeneratedPaperQuestion[]>>>(
    (acc, question) => {
      const paperName = question.questionPaperName || "Question Paper 1";
      const sectionKey = question.sectionName ? `Section ${question.sectionName}` : question.set;
      if (!acc[paperName]) acc[paperName] = {};
      if (!acc[paperName][sectionKey]) acc[paperName][sectionKey] = [];
      acc[paperName][sectionKey].push(question);
      return acc;
    },
    {},
  );
}

export function nextRuleVersion(rules: PaperRulesConfig | null | undefined): number {
  const current = Number(rules?.ruleVersion ?? 0);
  return Number.isFinite(current) && current > 0 ? current + 1 : 1;
}

export function stampRulesWithVersion(
  rules: PaperRulesConfig,
  ruleVersion: number,
): PaperRulesConfig {
  return {
    ...rules,
    ruleVersion,
    generatedAt: new Date().toISOString(),
  };
}
