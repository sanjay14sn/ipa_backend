import { Inject, Injectable, forwardRef } from "@nestjs/common";
import { CsvParserService } from "@modules/bulk-import/application/services/csv-parser.service";
import { LookupResolverService } from "@modules/bulk-import/application/services/lookup-resolver.service";
import {
  BulkCommitResponse,
  BulkPreviewResponse,
  PreviewRow,
} from "@modules/bulk-import/application/dto/bulk-preview-response.dto";
import { ContractingReadFacade } from "@contracting/application/services/contracting-read.facade";
import { LevelRepository } from "@academic-catalog/infrastructure/repositories/level.repository";
import { StreamRepository } from "@academic-catalog/infrastructure/repositories/stream.repository";
import { StreamTransitionRepository } from "@academic-catalog/infrastructure/repositories/stream-transition.repository";
import { StudentEnrollmentService } from "./student-enrollment.service";

const REQUIRED_FIELDS = [
  "name",
  "sex",
  "dateOfBirth",
  "dateOfJoining",
  // Parent details — all required.
  "fatherName",
  "fatherContactNo",
  "fatherOccupation",
  "fatherQualification",
  "motherName",
  "motherContactNo",
  "motherOccupation",
  "motherQualification",
  "email",
  "residentialAddress",
  "standard",
] as const;

/**
 * Bulk import is for **existing / transfer students only** — every row is
 * treated as `existing=true`. New enrollments must go through the
 * single-create modal. The previous-level fields below are therefore
 * unconditionally required. `previousTheoryMarks` and `previousTotalMarks`
 * were removed when SLP dropped those columns — `totalMarks` now lives on
 * the Level entity.
 */
const PREVIOUS_LEVEL_REQUIRED_FIELDS = [
  "previousLevelId",
  "previousMarks",
  "previousCompletedAt",
  "previousInstructorId",
] as const;

function parseTruthy(value: string | undefined): boolean {
  if (!value) return false;
  const norm = value.trim().toLowerCase();
  return norm === "true" || norm === "yes" || norm === "y" || norm === "1";
}

/** Lookup-field shapes — self-describing `{id, …}` objects so each row
 *  carries the canonical DB name without needing a frontend lookup map. */
export interface FranchiseRef {
  id: string;
  name: string;
}
export interface ProgramRef {
  id: number;
  name: string;
}
export interface StreamRef {
  id: number;
  name: string;
}
export interface LevelRef {
  id: number;
  code: string;
  name: string;
  /** Owning stream — surfaced so the UI can filter levels by stream. */
  streamId: number;
}
/** Like LevelRef but tagged with `viaTransition` and the source stream name
 *  so the dropdown can label cross-stream candidates clearly. */
export interface EligiblePreviousLevelRef extends LevelRef {
  streamName: string;
  viaTransition: boolean;
}
export interface InstructorRef {
  id: number;
  instructorCode: string;
  name: string;
}

/**
 * The single commit-ready shape per row. Lookup fields hold resolved
 * `{id, name, …}` objects (null when the CSV value couldn't be matched);
 * other fields hold strings / numbers as appropriate.
 */
export interface StudentRowData {
  franchise: FranchiseRef | null;
  program: ProgramRef | null;
  stream: StreamRef | null;
  level: LevelRef | null;
  // Student info
  name: string;
  sex: string;
  dateOfBirth: string;
  dateOfJoining: string;
  standard: string;
  idCardIssued: boolean;
  // Parent info — full details for both parents
  fatherName: string;
  fatherContactNo: string;
  fatherOccupation: string;
  fatherQualification: string;
  motherName: string;
  motherContactNo: string;
  motherOccupation: string;
  motherQualification: string;
  // Contact
  email: string;
  residentialAddress: string;
  existing: boolean;
  // Previous level (transfer-in info)
  previousLevel: LevelRef | null;
  /** Valid previousLevel choices for the picked `level` — populated by the
   *  server per-row (same-stream predecessors + cross-stream transition
   *  sources). The frontend renders these in the prev-level dropdown so
   *  the admin can switch between e.g. `Regular L5` and `Elementary L6`
   *  when both are valid via a stream transition. */
  previousLevelOptions: EligiblePreviousLevelRef[];
  previousMarks: number | null;
  previousCompletedAt: string;
  previousInstructor: InstructorRef | null;
  materialsOrdered: boolean;
  previousCertificateDispatched: boolean;
}

@Injectable()
export class StudentBulkImportService {
  constructor(
    private readonly csv: CsvParserService,
    private readonly resolver: LookupResolverService,
    private readonly enrollment: StudentEnrollmentService,
    private readonly levelRepo: LevelRepository,
    private readonly streamRepo: StreamRepository,
    private readonly streamTransitions: StreamTransitionRepository,
    @Inject(forwardRef(() => ContractingReadFacade))
    private readonly agreements: ContractingReadFacade,
  ) {}

  /**
   * Per-level eligible previous-level candidates — single inverse query on
   * the denormalized `Level.nextLevelId` chain. A predecessor is
   * `viaTransition` iff its stream differs from the current level's stream.
   * Mirrors `LevelService.getEligiblePreviousLevels` but inlined to avoid
   * a circular import with AcademicCatalogModule.
   */
  private async eligiblePreviousLevelsFor(
    currentLevelId: number,
  ): Promise<EligiblePreviousLevelRef[]> {
    const current = await this.levelRepo.findById(currentLevelId);
    if (!current) return [];

    const predecessors =
      await this.levelRepo.findByPredecessors(currentLevelId);
    if (predecessors.length === 0) return [];

    const streamIds = Array.from(new Set(predecessors.map((p) => p.streamId)));
    const streams = await this.streamRepo.findByIds(streamIds);
    const streamNameById = new Map(streams.map((s) => [s.id, s.name]));

    return predecessors.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      streamId: p.streamId,
      streamName: streamNameById.get(p.streamId) ?? "",
      viaTransition: p.streamId !== current.streamId,
    }));
  }

  async preview(
    buffer: Buffer,
  ): Promise<BulkPreviewResponse<StudentRowData>> {
    const parsed = await this.csv.parse(buffer);
    const expectedFieldCount = parsed.headers.length;

    const franchiseNames = parsed.rows.map((r) => r.data.franchiseName);
    const programCodes = parsed.rows.map((r) => r.data.programCode);
    const [franchiseMap, programMap] = await Promise.all([
      this.resolver.resolveFranchises(franchiseNames),
      this.resolver.resolvePrograms(programCodes),
    ]);

    // Stream lookups depend on programId — collect (programId, streamName) pairs.
    const streamLookupItems: Array<{ programId: number; name: string }> = [];
    for (const r of parsed.rows) {
      const programId = programMap.get(r.data.programCode);
      if (programId == null || !r.data.streamName) continue;
      streamLookupItems.push({ programId, name: r.data.streamName });
    }
    const streamMap = await this.resolver.resolveStreams(streamLookupItems);

    // Level lookups (current + previous when applicable), batched once.
    const levelLookupItems: Array<{ programId: number; code: string }> = [];
    const instructorCodes: string[] = [];
    for (const r of parsed.rows) {
      const programId = programMap.get(r.data.programCode);
      if (programId == null) continue;
      if (r.data.levelCode) {
        levelLookupItems.push({ programId, code: r.data.levelCode });
      }
      if (parseTruthy(r.data.existing)) {
        if (r.data.previousLevelCode) {
          levelLookupItems.push({
            programId,
            code: r.data.previousLevelCode,
          });
        }
        if (r.data.previousInstructorCode) {
          instructorCodes.push(r.data.previousInstructorCode);
        }
      }
    }
    const [levelMap, instructorMap] = await Promise.all([
      this.resolver.resolveLevels(levelLookupItems),
      this.resolver.resolveInstructors(instructorCodes),
    ]);

    // Agreement-validity: batched per unique (franchiseId, programId) pair.
    const agreementValidityMap = new Map<string, boolean>();
    const agreementPairs = new Set<string>();
    const agreementPairData: Array<{ franchiseId: string; programId: number }> =
      [];
    for (const r of parsed.rows) {
      const fid = franchiseMap.get(r.data.franchiseName);
      const pid = programMap.get(r.data.programCode);
      if (!fid || pid == null) continue;
      const key = `${fid}|${pid}`;
      if (agreementPairs.has(key)) continue;
      agreementPairs.add(key);
      agreementPairData.push({ franchiseId: fid, programId: pid });
    }
    await Promise.all(
      agreementPairData.map(async ({ franchiseId, programId }) => {
        const active =
          await this.agreements.getCurrentActiveAgreementForProgram(
            franchiseId,
            programId,
          );
        agreementValidityMap.set(`${franchiseId}|${programId}`, active != null);
      }),
    );

    // Pre-compute eligible previous-level candidates per unique resolved level
    // so the per-row map below stays synchronous. Only fetched for levels that
    // actually appear in the CSV's resolved levelMap.
    const uniqueLevelIds = Array.from(
      new Set(Array.from(levelMap.values()).map((l) => l.id)),
    );
    const eligibilityByLevelId = new Map<number, EligiblePreviousLevelRef[]>();
    await Promise.all(
      uniqueLevelIds.map(async (levelId) => {
        const candidates = await this.eligiblePreviousLevelsFor(levelId);
        eligibilityByLevelId.set(levelId, candidates);
      }),
    );

    const rows: Array<PreviewRow<StudentRowData>> = parsed.rows.map((r) => {
      const errors: Array<{ field: string; message: string }> = this._validateRowShape(r, expectedFieldCount);
      const { franchise, program, stream, level, errors: refErrors } = this._resolvePlacementRefs(r, {
        franchiseMap,
        programMap,
        streamMap,
        levelMap,
        agreementValidityMap,
      });
      errors.push(...refErrors);
      const { previousLevel, previousInstructor, previousMarks, errors: prevErrors } =
        this._resolvePreviousLevelRefs(r, franchise, stream, program, levelMap, instructorMap);
      errors.push(...prevErrors);

      const previousLevelOptions: EligiblePreviousLevelRef[] = level
        ? (eligibilityByLevelId.get(level.id) ?? [])
        : [];

      const data: StudentRowData = {
        franchise,
        program,
        stream,
        level,
        name: r.data.name ?? "",
        sex: r.data.sex ?? "",
        dateOfBirth: r.data.dateOfBirth ?? "",
        dateOfJoining: r.data.dateOfJoining ?? "",
        standard: r.data.standard ?? "",
        idCardIssued: parseTruthy(r.data.idCardIssued),
        fatherName: r.data.fatherName ?? "",
        fatherContactNo: r.data.fatherContactNo ?? "",
        fatherOccupation: r.data.fatherOccupation ?? "",
        fatherQualification: r.data.fatherQualification ?? "",
        motherName: r.data.motherName ?? "",
        motherContactNo: r.data.motherContactNo ?? "",
        motherOccupation: r.data.motherOccupation ?? "",
        motherQualification: r.data.motherQualification ?? "",
        email: r.data.email ?? "",
        residentialAddress: r.data.residentialAddress ?? "",
        existing: true,
        previousLevel,
        previousLevelOptions,
        previousMarks,
        previousCompletedAt: r.data.previousCompletedAt ?? "",
        previousInstructor,
        materialsOrdered: parseTruthy(r.data.materialsOrdered),
        previousCertificateDispatched: parseTruthy(r.data.previousCertificateDispatched),
      };

      return { rowIndex: r.rowIndex, data, errors, warnings: [] };
    });

    const valid = rows.filter((r) => r.errors.length === 0).length;
    return {
      rows,
      summary: { total: rows.length, valid, invalid: rows.length - valid },
    };
  }

  private _validateRowShape(
    r: { fieldCount: number; data: Record<string, string> },
    expectedFieldCount: number,
  ): Array<{ field: string; message: string }> {
    const errors: Array<{ field: string; message: string }> = [];

    // Structural check first — if the row's raw field count doesn't match
    // the header count, an unquoted comma has shifted every cell after
    // that point. Surface ONE clear error pointing at the real fix
    // (wrap commas in quotes) instead of letting downstream validators
    // emit a cascade of "must be a number" / "not found" noise.
    if (r.fieldCount !== expectedFieldCount) {
      errors.push({
        field: "row",
        message:
          r.fieldCount > expectedFieldCount
            ? `Row has ${r.fieldCount} columns, expected ${expectedFieldCount}. A field likely contains an unquoted comma — wrap any text with commas in double quotes (e.g. "123 Main Street, Chennai").`
            : `Row has ${r.fieldCount} columns, expected ${expectedFieldCount}. Some fields are missing — check the row matches the header layout.`,
      });
    }

    // Required cell checks
    for (const field of REQUIRED_FIELDS) {
      if (!r.data[field]) {
        errors.push({ field, message: `${field} is required` });
      }
    }

    return errors;
  }

  private _resolvePlacementRefs(
    r: { data: Record<string, string> },
    maps: {
      franchiseMap: Map<string, string>;
      programMap: Map<string, number>;
      streamMap: Map<string, import("@modules/bulk-import/application/services/lookup-resolver.service").ResolvedStream>;
      levelMap: Map<string, import("@modules/bulk-import/application/services/lookup-resolver.service").ResolvedLevel>;
      agreementValidityMap: Map<string, boolean>;
    },
  ): {
    franchise: FranchiseRef | null;
    program: ProgramRef | null;
    stream: StreamRef | null;
    level: LevelRef | null;
    errors: Array<{ field: string; message: string }>;
  } {
    const errors: Array<{ field: string; message: string }> = [];
    const { franchiseMap, programMap, streamMap, levelMap, agreementValidityMap } = maps;

    // Franchise: build {id, name} object from CSV name + resolved ID.
    let franchise: FranchiseRef | null = null;
    const franchiseId = r.data.franchiseName
      ? franchiseMap.get(r.data.franchiseName)
      : undefined;
    if (!r.data.franchiseName) {
      errors.push({ field: "franchise", message: "Franchise is required" });
    } else if (!franchiseId) {
      errors.push({
        field: "franchise",
        message: `Franchise '${r.data.franchiseName}' not found`,
      });
    } else {
      franchise = { id: franchiseId, name: r.data.franchiseName };
    }

    // Program
    let program: ProgramRef | null = null;
    const programId = r.data.programCode
      ? programMap.get(r.data.programCode)
      : undefined;
    if (!r.data.programCode) {
      errors.push({ field: "program", message: "Program is required" });
    } else if (programId == null) {
      errors.push({
        field: "program",
        message: `Program '${r.data.programCode}' not found`,
      });
    } else {
      program = { id: programId, name: r.data.programCode };
    }

    // Agreement validity
    if (franchise && program) {
      const ok = agreementValidityMap.get(`${franchise.id}|${program.id}`);
      if (ok === false) {
        errors.push({
          field: "program",
          message: `Franchise '${franchise.name}' has no active agreement for program '${program.name}'`,
        });
      }
    }

    // Stream (scoped by program)
    let stream: StreamRef | null = null;
    if (program && r.data.streamName) {
      const found = streamMap.get(`${program.id}|${r.data.streamName}`);
      if (found) {
        stream = found;
      } else {
        errors.push({
          field: "stream",
          message: `Stream '${r.data.streamName}' not found in program '${program.name}'`,
        });
      }
    } else if (!r.data.streamName) {
      errors.push({ field: "stream", message: "Stream is required" });
    }

    // Level (scoped by program); must also belong to the picked stream
    // (the unique index on levels is `(streamId, displayOrder)`).
    let level: LevelRef | null = null;
    if (program && r.data.levelCode) {
      const found = levelMap.get(`${program.id}|${r.data.levelCode}`);
      if (found) {
        if (stream && found.streamId !== stream.id) {
          errors.push({
            field: "level",
            message: `Level '${r.data.levelCode}' is not in stream '${stream.name}' (belongs to a different stream of program '${program.name}')`,
          });
        } else {
          level = found;
        }
      } else {
        errors.push({
          field: "level",
          message: `Level '${r.data.levelCode}' not found in program '${program.name}'`,
        });
      }
    } else if (!r.data.levelCode) {
      errors.push({ field: "level", message: "Level is required" });
    }

    return { franchise, program, stream, level, errors };
  }

  private _resolvePreviousLevelRefs(
    r: { data: Record<string, string> },
    franchise: FranchiseRef | null,
    stream: StreamRef | null,
    program: ProgramRef | null,
    levelMap: Map<string, import("@modules/bulk-import/application/services/lookup-resolver.service").ResolvedLevel>,
    instructorMap: Map<string, import("@modules/bulk-import/application/services/lookup-resolver.service").ResolvedInstructor>,
  ): {
    previousLevel: LevelRef | null;
    previousInstructor: InstructorRef | null;
    previousMarks: number | null;
    errors: Array<{ field: string; message: string }>;
  } {
    const errors: Array<{ field: string; message: string }> = [];
    let previousLevel: LevelRef | null = null;
    let previousInstructor: InstructorRef | null = null;
    let previousMarks: number | null = null;

    // previousLevelCode is no longer needed in the CSV — the frontend
    // auto-derives previousLevel from the picked level. The OTHER
    // previous-* fields are still required on every row.
    const checks: Array<[string, string]> = [
      ["previousMarks", "previousMarks"],
      ["previousCompletedAt", "previousCompletedAt"],
      ["previousInstructorCode", "previousInstructor"],
    ];
    for (const [srcKey, errKey] of checks) {
      if (!r.data[srcKey]) {
        errors.push({
          field: errKey,
          message: `${errKey} is required`,
        });
      }
    }

    if (program && r.data.previousLevelCode) {
      const found = levelMap.get(`${program.id}|${r.data.previousLevelCode}`);
      if (found) {
        if (stream && found.streamId !== stream.id) {
          errors.push({
            field: "previousLevel",
            message: `Previous level '${r.data.previousLevelCode}' is not in stream '${stream.name}' (belongs to a different stream)`,
          });
        } else {
          previousLevel = found;
        }
      } else {
        errors.push({
          field: "previousLevel",
          message: `Previous level '${r.data.previousLevelCode}' not found in program '${program.name}'`,
        });
      }
    }

    if (r.data.previousInstructorCode) {
      const entry = instructorMap.get(r.data.previousInstructorCode);
      if (!entry) {
        errors.push({
          field: "previousInstructor",
          message: `Course instructor '${r.data.previousInstructorCode}' not found`,
        });
      } else if (franchise && entry.franchiseId !== franchise.id) {
        errors.push({
          field: "previousInstructor",
          message: `Course instructor '${r.data.previousInstructorCode}' belongs to a different franchise (cannot be the previous CI for a student at '${franchise.name}')`,
        });
      } else {
        previousInstructor = {
          id: entry.id,
          instructorCode: r.data.previousInstructorCode,
          name: entry.name,
        };
      }
    }

    if (r.data.previousMarks) {
      const n = Number(r.data.previousMarks);
      if (!Number.isFinite(n)) {
        errors.push({
          field: "previousMarks",
          message: "previousMarks must be a number",
        });
      } else {
        previousMarks = n;
      }
    }

    return { previousLevel, previousInstructor, previousMarks, errors };
  }

  /**
   * Per-row commit. Failures on individual rows do not abort the batch.
   * Defense-in-depth: re-verifies the agreement still exists at commit time
   * (the preview is the primary check; this catches direct-API misuse).
   */
  async commit(
    rows: Array<{ rowIndex: number; data: StudentRowData }>,
    adminId: number,
  ): Promise<BulkCommitResponse<{ id: number; rollNo: string }>> {
    const created: BulkCommitResponse<{ id: number; rollNo: string }>["created"] =
      [];
    const failed: BulkCommitResponse<{ id: number; rollNo: string }>["failed"] =
      [];

    for (const row of rows) {
      try {
        const { franchise, program, level } = row.data;
        if (!franchise || !program || !level) {
          throw new Error(
            "franchise, program, and level are required for commit",
          );
        }

        const hasAgreement =
          (await this.agreements.getCurrentActiveAgreementForProgram(
            franchise.id,
            program.id,
          )) != null;
        if (!hasAgreement) {
          throw new Error(
            `Franchise ${franchise.id} has no active agreement for program ${program.id}`,
          );
        }

        const previousLevel =
          row.data.existing &&
          row.data.previousLevel &&
          row.data.previousMarks != null &&
          row.data.previousInstructor &&
          row.data.previousCompletedAt
            ? {
                levelId: row.data.previousLevel.id,
                marks: row.data.previousMarks,
                completedAt: row.data.previousCompletedAt,
                instructorId: row.data.previousInstructor.id,
                materialsOrdered: row.data.materialsOrdered,
                previousCertificateDispatched: row.data.previousCertificateDispatched,
              }
            : undefined;

        const record = await this.enrollment.enroll(
          adminId,
          franchise.id,
          {
            programId: program.id,
            levelId: level.id,
            name: row.data.name,
            sex: row.data.sex,
            dateOfBirth: row.data.dateOfBirth,
            dateOfJoining: row.data.dateOfJoining || undefined,
            fatherName: row.data.fatherName || undefined,
            fatherContactNo: row.data.fatherContactNo || undefined,
            fatherOccupation: row.data.fatherOccupation || undefined,
            fatherQualification: row.data.fatherQualification || undefined,
            motherName: row.data.motherName || undefined,
            motherContactNo: row.data.motherContactNo || undefined,
            motherOccupation: row.data.motherOccupation || undefined,
            motherQualification: row.data.motherQualification || undefined,
            email: row.data.email || undefined,
            residentialAddress: row.data.residentialAddress || undefined,
            standard: row.data.standard || undefined,
            idIssued: row.data.idCardIssued ? "Issued" : undefined,
            idIssueDate: row.data.idCardIssued ? (row.data.dateOfJoining || undefined) : undefined,
            existing: row.data.existing || undefined,
            previousLevel,
          } as any,
        );
        created.push({
          rowIndex: row.rowIndex,
          record: { id: record.id, rollNo: record.rollNo },
        });
      } catch (e) {
        failed.push({
          rowIndex: row.rowIndex,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }

    return { created, failed };
  }
}
