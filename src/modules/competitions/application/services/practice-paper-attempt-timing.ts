import type { PaperRulesConfig, PaperSectionRule } from "../dtos/paper-rules.dto";

export function parseSectionTimeToSeconds(time: string | undefined): number {
  if (!time) return 75;
  const minutes = parseFloat(String(time).trim());
  if (!Number.isFinite(minutes) || minutes <= 0) return 75;
  return Math.round(minutes * 60);
}

function sectionTimeFromRule(section: PaperSectionRule): number {
  const raw =
    section.ruleSource === "override"
      ? section.time || section.modelTime
      : section.modelTime || section.time;
  return parseSectionTimeToSeconds(raw);
}

export function resolveSectionTimeLimitSeconds(
  section: PaperSectionRule,
  rules: Pick<PaperRulesConfig, "sameTime" | "paperTime"> | null | undefined,
  sectionCount: number,
): number {
  const useUniform = rules?.sameTime !== false;
  if (useUniform && rules?.paperTime != null && rules.paperTime > 0 && sectionCount > 0) {
    const minutesPerSection = rules.paperTime / sectionCount;
    return Math.round(minutesPerSection * 60);
  }
  return sectionTimeFromRule(section);
}
