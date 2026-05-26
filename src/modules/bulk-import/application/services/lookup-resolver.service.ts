import { Inject, Injectable } from "@nestjs/common";

/**
 * Minimal "ports" the resolver needs from existing repositories.
 * The concrete repositories implement these (structurally) and are bound
 * by NestJS DI tokens in BulkImportModule.
 */
export interface ProgramLookupPort {
  findByNames(names: string[]): Promise<Array<{ id: number; name: string }>>;
}

export interface LevelLookupPort {
  findByProgramIdsAndCodes(
    items: Array<{ programId: number; code: string }>,
  ): Promise<
    Array<{
      id: number;
      programId: number;
      streamId: number;
      code: string;
      name: string;
    }>
  >;
}

export interface StreamLookupPort {
  findByProgramIdsAndNames(
    items: Array<{ programId: number; name: string }>,
  ): Promise<Array<{ id: number; programId: number; name: string }>>;
}

export interface FranchiseLookupPort {
  findByNames(names: string[]): Promise<Array<{ id: string; name: string }>>;
}

export interface FranchiseeLookupPort {
  findOneByEmail(
    email: string,
  ): Promise<{ id: number; email: string; phone: string } | null>;
  findOneByPhone(
    phone: string,
  ): Promise<{ id: number; email: string; phone: string } | null>;
}

export interface CourseInstructorLookupPort {
  findByInstructorCodes(
    codes: string[],
  ): Promise<
    Array<{
      id: number;
      instructorCode: string;
      franchiseId: string;
      name: string;
    }>
  >;
}

/** Per-CI resolution result. `franchiseId` lets callers enforce
 *  cross-aggregate consistency (transfer-student previous-CI must belong
 *  to the same franchise). `name` lets callers populate display objects. */
export interface ResolvedInstructor {
  id: number;
  franchiseId: string;
  name: string;
}

/** Per-level resolution result — code + name + streamId so callers can
 *  enforce same-stream rules and group levels by stream in the UI. */
export interface ResolvedLevel {
  id: number;
  code: string;
  name: string;
  streamId: number;
}

/** Per-stream resolution result. */
export interface ResolvedStream {
  id: number;
  name: string;
}

/** CI training levels are scoped only by program (no stream concept). */
export interface ResolvedCITrainingLevel {
  id: number;
  code: string;
  name: string;
}

export interface CITrainingLevelLookupPort {
  findByProgramIdsAndCodes(
    items: Array<{ programId: number; code: string }>,
  ): Promise<
    Array<{ id: number; programId: number; code: string; name: string }>
  >;
}

export const PROGRAM_LOOKUP_PORT = Symbol("PROGRAM_LOOKUP_PORT");
export const LEVEL_LOOKUP_PORT = Symbol("LEVEL_LOOKUP_PORT");
export const STREAM_LOOKUP_PORT = Symbol("STREAM_LOOKUP_PORT");
export const FRANCHISE_LOOKUP_PORT = Symbol("FRANCHISE_LOOKUP_PORT");
export const FRANCHISEE_LOOKUP_PORT = Symbol("FRANCHISEE_LOOKUP_PORT");
export const COURSE_INSTRUCTOR_LOOKUP_PORT = Symbol(
  "COURSE_INSTRUCTOR_LOOKUP_PORT",
);
export const CI_TRAINING_LEVEL_LOOKUP_PORT = Symbol(
  "CI_TRAINING_LEVEL_LOOKUP_PORT",
);

export interface FranchiseeLookup {
  id: number;
  email: string;
  phone: string;
}

@Injectable()
export class LookupResolverService {
  constructor(
    @Inject(PROGRAM_LOOKUP_PORT) private readonly programs: ProgramLookupPort,
    @Inject(LEVEL_LOOKUP_PORT) private readonly levels: LevelLookupPort,
    @Inject(STREAM_LOOKUP_PORT) private readonly streams: StreamLookupPort,
    @Inject(FRANCHISE_LOOKUP_PORT)
    private readonly franchises: FranchiseLookupPort,
    @Inject(FRANCHISEE_LOOKUP_PORT)
    private readonly franchisees: FranchiseeLookupPort,
    @Inject(COURSE_INSTRUCTOR_LOOKUP_PORT)
    private readonly instructors: CourseInstructorLookupPort,
    @Inject(CI_TRAINING_LEVEL_LOOKUP_PORT)
    private readonly ciTrainingLevels: CITrainingLevelLookupPort,
  ) {}

  async resolvePrograms(names: string[]): Promise<Map<string, number>> {
    const unique = Array.from(new Set(names.filter((n) => n)));
    if (unique.length === 0) return new Map();
    const rows = await this.programs.findByNames(unique);
    return new Map(rows.map((r) => [r.name, r.id]));
  }

  async resolveLevels(
    items: Array<{ programId: number; code: string }>,
  ): Promise<Map<string, ResolvedLevel>> {
    if (items.length === 0) return new Map();

    // Dedupe by composite key, preserving first-seen order.
    const seen = new Set<string>();
    const unique: Array<{ programId: number; code: string }> = [];
    for (const it of items) {
      if (!it.code) continue;
      const key = `${it.programId}|${it.code}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(it);
    }
    if (unique.length === 0) return new Map();

    const rows = await this.levels.findByProgramIdsAndCodes(unique);
    return new Map(
      rows.map((r) => [
        `${r.programId}|${r.code}`,
        { id: r.id, code: r.code, name: r.name, streamId: r.streamId },
      ]),
    );
  }

  /**
   * Resolve (programId, streamName) pairs to {id, name} stream objects.
   * Matching is **case-insensitive**, but the returned Map is keyed by the
   * caller's original input case so `streamMap.get('${programId}|${csvName}')`
   * works regardless of how the admin typed the name in the CSV.
   */
  async resolveStreams(
    items: Array<{ programId: number; name: string }>,
  ): Promise<Map<string, ResolvedStream>> {
    if (items.length === 0) return new Map();
    const seen = new Set<string>();
    const unique: Array<{ programId: number; name: string }> = [];
    for (const it of items) {
      if (!it.name) continue;
      const key = `${it.programId}|${it.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(it);
    }
    if (unique.length === 0) return new Map();
    const rows = await this.streams.findByProgramIdsAndNames(unique);
    // Build a lowercase lookup: `${programId}|${lowercase name}` → row.
    const byLower = new Map<string, ResolvedStream>();
    rows.forEach((r) =>
      byLower.set(`${r.programId}|${r.name.toLowerCase()}`, {
        id: r.id,
        name: r.name,
      }),
    );
    // Key the result by the ORIGINAL input case so callers can look up by
    // whatever the CSV had.
    const result = new Map<string, ResolvedStream>();
    unique.forEach((it) => {
      const found = byLower.get(`${it.programId}|${it.name.toLowerCase()}`);
      if (found) result.set(`${it.programId}|${it.name}`, found);
    });
    return result;
  }

  async resolveFranchises(names: string[]): Promise<Map<string, string>> {
    const unique = Array.from(new Set(names.filter((n) => n)));
    if (unique.length === 0) return new Map();
    const rows = await this.franchises.findByNames(unique);
    return new Map(rows.map((r) => [r.name, r.id]));
  }

  async findFranchiseeByEmail(
    email: string,
  ): Promise<FranchiseeLookup | null> {
    return this.franchisees.findOneByEmail(email);
  }

  async findFranchiseeByPhone(
    phone: string,
  ): Promise<FranchiseeLookup | null> {
    return this.franchisees.findOneByPhone(phone);
  }

  /**
   * Resolve `instructorCode` strings to `{id, franchiseId}` entries.
   * One batched IN-query. Callers compare `franchiseId` to enforce
   * cross-aggregate consistency rules.
   */
  async resolveInstructors(
    codes: string[],
  ): Promise<Map<string, ResolvedInstructor>> {
    const unique = Array.from(new Set(codes.filter((c) => c)));
    if (unique.length === 0) return new Map();
    const rows = await this.instructors.findByInstructorCodes(unique);
    return new Map(
      rows.map((r) => [
        r.instructorCode,
        { id: r.id, franchiseId: r.franchiseId, name: r.name },
      ]),
    );
  }

  /**
   * Resolve (programId, code) pairs to CI training level IDs.
   * Map key is `${programId}|${code}` matching the per-program-unique index.
   */
  async resolveCITrainingLevels(
    items: Array<{ programId: number; code: string }>,
  ): Promise<Map<string, ResolvedCITrainingLevel>> {
    if (items.length === 0) return new Map();
    const seen = new Set<string>();
    const unique: Array<{ programId: number; code: string }> = [];
    for (const it of items) {
      if (!it.code) continue;
      const key = `${it.programId}|${it.code}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(it);
    }
    if (unique.length === 0) return new Map();
    const rows = await this.ciTrainingLevels.findByProgramIdsAndCodes(unique);
    return new Map(
      rows.map((r) => [
        `${r.programId}|${r.code}`,
        { id: r.id, code: r.code, name: r.name },
      ]),
    );
  }
}
