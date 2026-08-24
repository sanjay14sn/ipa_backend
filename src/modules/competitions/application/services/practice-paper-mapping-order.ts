import { Op } from "@sequelize/core";
import type { PracticePaperMapping } from "../../infrastructure/persistence/practice-paper-mapping.model";
import type { ProgramRepository } from "../../../academic-catalog/infrastructure/repositories/program.repository";
import type { StreamRepository } from "../../../academic-catalog/infrastructure/repositories/stream.repository";
import type { LevelRepository } from "../../../academic-catalog/infrastructure/repositories/level.repository";

export type PracticePaperMappingSortIndex = {
  programOrderByName: Map<string, number>;
  streamOrderByKey: Map<string, number>;
  levelOrderByKey: Map<string, number>;
};

type MappingSortRow = {
  program?: string | null;
  stream: string;
  level: string;
  paper: string;
  id: number;
};

/** Competition mapping UI order: Regular → Elementary → Grandmaster. */
const COMPETITION_STREAM_SORT_ORDER: Readonly<Record<string, number>> = {
  Regular: 1,
  Elementary: 2,
  Grandmaster: 3,
};

/** Fallback when catalog level row is missing — parses "Level 3" → 3. */
export function parseLevelSortOrder(levelName: string): number {
  const match = levelName.match(/(\d+)/);
  return match ? Number.parseInt(match[1], 10) : Number.MAX_SAFE_INTEGER;
}

function resolveStreamSortOrder(
  mapping: MappingSortRow,
  index: PracticePaperMappingSortIndex,
): number {
  const competitionOrder = COMPETITION_STREAM_SORT_ORDER[mapping.stream];
  if (competitionOrder != null) {
    return competitionOrder;
  }
  const program = (mapping.program || "Abacus").trim();
  return index.streamOrderByKey.get(`${program}|${mapping.stream}`) ?? Number.MAX_SAFE_INTEGER;
}

function resolveLevelSortOrder(
  mapping: MappingSortRow,
  index: PracticePaperMappingSortIndex,
): number {
  const program = (mapping.program || "Abacus").trim();
  const fromCatalog = index.levelOrderByKey.get(
    `${program}|${mapping.stream}|${mapping.level}`,
  );
  if (fromCatalog != null) {
    return fromCatalog;
  }
  return parseLevelSortOrder(mapping.level);
}

export async function buildPracticePaperMappingSortIndex(
  mappings: Array<{ program?: string | null; stream: string; level: string }>,
  deps: {
    programRepo: ProgramRepository;
    streamRepo: StreamRepository;
    levelRepo: LevelRepository;
  },
): Promise<PracticePaperMappingSortIndex> {
  const programNames = [
    ...new Set(mappings.map((mapping) => (mapping.program || "Abacus").trim()).filter(Boolean)),
  ];
  if (programNames.length === 0) {
    programNames.push("Abacus");
  }

  const programs = await deps.programRepo.findByNames(programNames);
  const programOrderByName = new Map(programs.map((program) => [program.name, program.id]));
  const programNameById = new Map(programs.map((program) => [program.id, program.name]));

  const streams = (
    await Promise.all(programs.map((program) => deps.streamRepo.findAllForProgram(program.id)))
  ).flat();

  const streamOrderByKey = new Map<string, number>();
  const streamMetaById = new Map<number, { programName: string; streamName: string }>();

  for (const stream of streams) {
    const programName = programNameById.get(stream.programId ?? -1) ?? "Abacus";
    streamOrderByKey.set(
      `${programName}|${stream.name}`,
      COMPETITION_STREAM_SORT_ORDER[stream.name] ?? stream.displayOrder,
    );
    streamMetaById.set(stream.id, { programName, streamName: stream.name });
  }

  const streamIds = streams.map((stream) => stream.id);
  const levels =
    streamIds.length > 0
      ? await deps.levelRepo.findAll({
          where: { streamId: { [Op.in]: streamIds } } as any,
          attributes: ["streamId", "name", "displayOrder"],
        } as any)
      : [];

  const levelOrderByKey = new Map<string, number>();
  for (const level of levels) {
    const meta = streamMetaById.get(level.streamId);
    if (!meta) continue;
    levelOrderByKey.set(
      `${meta.programName}|${meta.streamName}|${level.name}`,
      level.displayOrder,
    );
  }

  return { programOrderByName, streamOrderByKey, levelOrderByKey };
}

export function comparePracticePaperMappings(
  a: MappingSortRow,
  b: MappingSortRow,
  index: PracticePaperMappingSortIndex,
): number {
  const sortKey = (mapping: MappingSortRow): [number, number, number] => {
    const program = (mapping.program || "Abacus").trim();
    const programOrder = index.programOrderByName.get(program) ?? Number.MAX_SAFE_INTEGER;
    const streamOrder = resolveStreamSortOrder(mapping, index);
    const levelOrder = resolveLevelSortOrder(mapping, index);
    return [programOrder, streamOrder, levelOrder];
  };

  const left = sortKey(a);
  const right = sortKey(b);
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) {
      return left[i] - right[i];
    }
  }

  const paperCompare = a.paper.localeCompare(b.paper);
  if (paperCompare !== 0) {
    return paperCompare;
  }
  return a.id - b.id;
}

export function sortPracticePaperMappings<T extends PracticePaperMapping>(
  mappings: T[],
  index: PracticePaperMappingSortIndex,
): T[] {
  return [...mappings].sort((left, right) => comparePracticePaperMappings(left, right, index));
}
