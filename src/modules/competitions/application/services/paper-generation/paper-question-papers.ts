import type { PaperRulesConfig, QuestionPaperConfig } from "../../dtos/paper-rules.dto";

export function resolveQuestionPapers(
  rules: PaperRulesConfig | null | undefined,
): QuestionPaperConfig[] {
  const sharedSections = rules?.sections?.length ? rules.sections : [];

  if (Array.isArray(rules?.questionPapers)) {
    if (rules.questionPapers.length > 0) {
      return rules.questionPapers.map((paper) => ({
        ...paper,
        sections: sharedSections.length
          ? sharedSections.map((section) => {
              const existing = paper.sections?.find((item) => item.name === section.name);
              return {
                ...section,
                id: existing?.id ?? `${paper.id}-${section.name}`,
              };
            })
          : (paper.sections ?? []),
      }));
    }
    // Treat an empty questionPapers array as "not configured yet" and fall through.
  }

  if (sharedSections.length) {
    return [
      {
        id: "1",
        name: "Question Paper 1",
        sections: sharedSections,
      },
    ];
  }
  return [];
}

/** When admin has not configured rules.questionPapers yet, expose the mapping row as one unlockable paper. */
export function resolveQuestionPapersForMapping(mapping: {
  id: number;
  paper?: string | null;
  rules?: PaperRulesConfig | null;
}): QuestionPaperConfig[] {
  const fromRules = resolveQuestionPapers(mapping.rules);
  if (fromRules.length > 0) {
    return fromRules;
  }

  const label = mapping.paper?.trim() || String(mapping.id);
  return [
    {
      id: String(mapping.id),
      name: `Paper ${label}`,
      sections: mapping.rules?.sections ?? [],
    },
  ];
}

export function questionPaperIdMatches(
  paperId: string | number | undefined,
  filterId: string | number | undefined,
): boolean {
  if (paperId == null || filterId == null || filterId === "") return false;
  return String(paperId) === String(filterId);
}

export function questionPaperNameMatches(
  paperName: string | undefined,
  filterName: string | undefined,
): boolean {
  if (!paperName || !filterName) return false;
  return paperName.trim() === filterName.trim();
}

export function questionBelongsToQuestionPaper(
  question: { questionPaperName?: string; set?: string; [key: string]: unknown },
  paperName: string,
): boolean {
  const normalizedName = paperName.trim();
  if (!normalizedName) return false;
  if (questionPaperNameMatches(question.questionPaperName, normalizedName)) {
    return true;
  }
  return (
    typeof question.set === "string" && question.set.startsWith(`${normalizedName} ·`)
  );
}

export function filterQuestionPapersByTarget(
  papers: QuestionPaperConfig[],
  filter?: { questionPaperId?: string; questionPaperName?: string },
): QuestionPaperConfig[] {
  if (!filter?.questionPaperId && !filter?.questionPaperName) {
    return papers;
  }
  return papers.filter(
    (paper) =>
      questionPaperIdMatches(paper.id, filter.questionPaperId) ||
      questionPaperNameMatches(paper.name, filter.questionPaperName),
  );
}

export function findQuestionPaperInRules(
  rules: PaperRulesConfig | null | undefined,
  filter?: { questionPaperId?: string; questionPaperName?: string },
): QuestionPaperConfig | undefined {
  return filterQuestionPapersByTarget(resolveQuestionPapers(rules), filter)[0];
}

export function findQuestionPaperInMapping(
  mapping: {
    id: number;
    paper?: string | null;
    rules?: PaperRulesConfig | null;
  },
  filter?: { questionPaperId?: string; questionPaperName?: string },
): QuestionPaperConfig | undefined {
  return filterQuestionPapersByTarget(resolveQuestionPapersForMapping(mapping), filter)[0];
}

/** Prefer mapping rules, but trust the unlock row when admin rules and unlock ids diverge. */
export function resolvePaperConfigForUnlock(
  mapping: {
    id: number;
    paper?: string | null;
    rules?: PaperRulesConfig | null;
  },
  unlock: { questionPaperId: string; questionPaperName: string },
): QuestionPaperConfig {
  const byId = findQuestionPaperInMapping(mapping, {
    questionPaperId: unlock.questionPaperId,
  });
  if (byId) {
    return byId;
  }

  const byName = findQuestionPaperInMapping(mapping, {
    questionPaperName: unlock.questionPaperName,
  });
  if (byName) {
    return byName;
  }

  const papers = resolveQuestionPapersForMapping(mapping);
  if (papers.length === 1) {
    return {
      ...papers[0],
      id: unlock.questionPaperId,
      name: unlock.questionPaperName,
    };
  }

  return {
    id: unlock.questionPaperId,
    name: unlock.questionPaperName,
    sections: mapping.rules?.sections ?? [],
  };
}

/** Keep rules.sections authoritative and sync every question paper before save/generate. */
export function normalizePaperRulesFromSharedSections(
  rules: PaperRulesConfig | null | undefined,
): PaperRulesConfig {
  if (!rules) return {};
  const questionPapers = resolveQuestionPapers(rules);
  const sharedSections = rules.sections?.length
    ? rules.sections
    : (questionPapers[0]?.sections ?? []);
  return {
    ...rules,
    sections: sharedSections,
    questionPapers,
  };
}
