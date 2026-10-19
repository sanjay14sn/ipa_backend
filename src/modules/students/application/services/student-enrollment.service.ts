// ipa-new/src/modules/students/application/services/student-enrollment.service.ts
import { Inject, Injectable } from "@nestjs/common";
import { StudentRepository } from "../../infrastructure/repositories/student.repository";
import { StudentMapper } from "../../infrastructure/mappers/student.mapper";
import { StudentNotFoundError } from "../../students.errors";
import { ErrorException } from "@shared/errors/error-exception";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { EnrollStudentDto } from "../dto/enroll-student.dto";
import {
  UpdateStudentDto,
  UpdateStudentFranchiseDto,
  UpdateStudentSelfDto,
} from "../dto/update-student.dto";
import { StudentLevelProgressionService } from "./student-level-progression.service";
import { FranchiseRepository } from "@franchise-network/infrastructure/repositories/franchise.repository";
import { LevelRepository } from "@academic-catalog/infrastructure/repositories/level.repository";
import { StreamTransitionRepository } from "@academic-catalog/infrastructure/repositories/stream-transition.repository";
import { CONTRACTING_READER, type ContractingReader } from "@contracting/index-contracts";
import { buildStudentCode } from "@shared/ids/entity-codes";
import { CounterRepository } from "@shared/ids/counter.repository";
import { AcademicCatalogReadFacade } from "@academic-catalog/application/services/academic-catalog-read.facade";
import { TransactionService } from "@infra/database/transaction.service";
import {
  FRANCHISE_READER,
  type FranchiseReader,
} from "@franchise-network/index-contracts";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { buildStudentExportCsv } from "./student-csv.builder";
import { StudentFeeConfigurationService } from "./student-fee-configuration.service";

@Injectable()
export class StudentEnrollmentService {
  constructor(
    private readonly repo: StudentRepository,
    private readonly progression: StudentLevelProgressionService,
    private readonly franchises: FranchiseRepository,
    private readonly levels: LevelRepository,
    private readonly streamTransitions: StreamTransitionRepository,    @Inject(CONTRACTING_READER)    private readonly agreements: ContractingReader,
    private readonly catalog: AcademicCatalogReadFacade,
    private readonly counters: CounterRepository,
    private readonly transactions: TransactionService,
    @Inject(FRANCHISE_READER)
    private readonly franchiseReads: FranchiseReader,
    private readonly feeConfigurations: StudentFeeConfigurationService,
  ) {}

  async listByFranchise(
    franchiseId: string,
    query: ListQueryDto = {},
    scope: { programId?: number; agreementId?: number } = {},
  ) {
    const programId =
      (await this.agreements.resolveProgramScopeForFranchise(franchiseId, {
        programId: scope.programId,
        agreementId: scope.agreementId,
      })) ?? undefined;
    const result = await this.repo.listByFranchise(franchiseId, query, programId);
    const rows = await this.feeConfigurations.attachSummaries(result.rows);
    return {
      ...result,
      rows: rows.map((row) => this.toFranchiseListPlainRow(row)),
    };
  }

  /** Plain JSON rows so virtual fields (feeConfiguration, materialsOrdered) serialize. */
  private toFranchiseListPlainRow(row: unknown) {
    const model = row as {
      get?: (opts: { plain: true }) => Record<string, unknown>;
      feeConfiguration?: unknown;
      materialsOrdered?: unknown;
    };
    const plain =
      typeof model.get === "function"
        ? model.get({ plain: true })
        : ({ ...(row as Record<string, unknown>) } as Record<string, unknown>);
    if (model.feeConfiguration !== undefined) {
      plain.feeConfiguration = model.feeConfiguration;
    }
    if (model.materialsOrdered !== undefined) {
      plain.materialsOrdered = model.materialsOrdered;
    }
    return plain;
  }

  /** Admin list rows carry the enrolment agreement id + its current status. */
  async listForAdmin(query: ListQueryDto = {}, admin?: AdminJwtPayload) {
    // Staff admins see only the franchises assigned to them; super admins are
    // unrestricted (the port returns null for those).
    const visible = await this.franchiseReads.listVisibleFranchiseIdsForAdmin(
      admin as never,
    );
    const page = await this.repo.listForAdmin(query, visible);
    const agreementIds = Array.from(
      new Set(
        page.rows
          .map((r) => r.enrolledAgreementId)
          .filter((id): id is number => id != null),
      ),
    );
    const statuses = agreementIds.length
      ? await this.agreements.getAgreementStatusesByIds(agreementIds)
      : new Map<number, string>();
    return {
      ...page,
      rows: page.rows.map((r) => ({
        ...(typeof (r as any).get === "function"
          ? (r as any).get({ plain: true })
          : r),
        agreementStatus:
          r.enrolledAgreementId != null
            ? (statuses.get(r.enrolledAgreementId) ?? null)
            : null,
      })),
    };
  }

  /**
   * Full filtered roster as CSV — same filters/search and staff-admin
   * scoping as {@link listForAdmin}, without pagination.
   */
  async exportForAdminCsv(
    query: ListQueryDto = {},
    admin?: AdminJwtPayload,
  ): Promise<string> {
    const visible = await this.franchiseReads.listVisibleFranchiseIdsForAdmin(
      admin as never,
    );
    const rows = await this.repo.listAllForAdminExport(query, visible);
    return buildStudentExportCsv(
      rows.map((r) =>
        typeof (r as any).get === "function"
          ? (r as any).get({ plain: true })
          : (r as unknown as Record<string, unknown>),
      ),
    );
  }

  /**
   * Admin single-student read. Scoped: a staff admin may only see students in a
   * franchise assigned to them. Super admins are unrestricted.
   */
  async findById(id: number, admin?: AdminJwtPayload) {
    const row = await this.repo.findById(id);
    if (!row) throw new StudentNotFoundError();
    await this.assertAdminCanSee(row.franchiseId, admin);
    return row;
  }

  /** Shared scope check for the admin-facing single-record reads. */
  private async assertAdminCanSee(
    franchiseId: string,
    admin?: AdminJwtPayload,
  ): Promise<void> {
    const visible = await this.franchiseReads.listVisibleFranchiseIdsForAdmin(
      admin as never,
    );
    if (visible == null) return;
    if (!visible.includes(franchiseId)) throw new ErrorException("FORBIDDEN");
  }

  async findByIdForFranchise(id: number, franchiseId: string) {
    const s = await this.repo.findById(id);
    if (!s) throw new StudentNotFoundError();
    if (s.franchiseId !== franchiseId) throw new ErrorException("FORBIDDEN");
    return s;
  }

  listEligible(franchiseId: string) {
    return this.repo.findEligibleByFranchise(franchiseId);
  }

  async updateLevel(studentId: number, levelId: number, updatedBy: number) {
    const row = await this.repo.findById(studentId);
    if (!row) throw new StudentNotFoundError();
    StudentMapper.toDomain(row).promoteToLevel(levelId, updatedBy);
    await this.repo.updateLevel(studentId, levelId, updatedBy);
    // Create a fresh progression row for the new level (materialsOrdered = false)
    await this.progression.createForLevel(studentId, levelId, updatedBy);
  }

  async updateForFranchise(
    studentId: number,
    franchiseId: string,
    dto: UpdateStudentFranchiseDto,
    updatedBy: number,
  ) {
    const row = await this.repo.findById(studentId);
    if (!row) throw new StudentNotFoundError();
    if (row.franchiseId !== franchiseId) throw new ErrorException("FORBIDDEN");
    const patch = Object.fromEntries(
      Object.entries({ ...dto, updatedBy }).filter(([, v]) => v !== undefined)
    );
    await this.repo.update({ id: studentId } as any, patch as any);
    return this.repo.findById(studentId);
  }

  async updateForSelf(studentId: number, dto: UpdateStudentSelfDto) {
    const row = await this.repo.findById(studentId);
    if (!row) throw new StudentNotFoundError();
    const patch = Object.fromEntries(
      Object.entries({ ...dto, updatedBy: studentId }).filter(
        ([, v]) => v !== undefined,
      ),
    );
    await this.repo.update({ id: studentId } as any, patch as any);
    return this.repo.findAuthProfileById(studentId);
  }

  async updateForAdmin(
    studentId: number,
    dto: UpdateStudentDto,
    updatedBy: number,
  ) {
    const row = await this.repo.findById(studentId);
    if (!row) throw new StudentNotFoundError();

    // If levelId changed, use the dedicated updateLevel (manual correction — no progression row).
    const { levelId, ...rest } = dto;
    if (levelId !== undefined && levelId !== row.levelId) {
      // TODO: wrap levelId change + field patch in a transaction (TransactionService.run)
      // Admin manual correction: bypass entity invariant to allow level updates on inactive students.
      await this.repo.updateLevel(studentId, levelId, updatedBy);
    }

    // Patch remaining fields (levelId already handled above if changed).
    const patch = Object.fromEntries(
      Object.entries({ ...rest, updatedBy }).filter(([, v]) => v !== undefined)
    );
    if (Object.keys(patch).length > 1) { // always has updatedBy
      await this.repo.update({ id: studentId } as any, patch as any);
    }

    return this.repo.findById(studentId);
  }

  async enroll(
    franchiseeId: number,
    franchiseId: string,
    dto: EnrollStudentDto,
  ) {
    const franchise = await this.franchises.findById(franchiseId);
    if (!franchise) {
      throw new ErrorException("NOT_FOUND", "Franchise not found");
    }

    // Students enrol UNDER an agreement: the current ACTIVE agreement for
    // (franchise, program) is resolved here and stamped on the row. No
    // active agreement -> enrolment is rejected outright.
    const agreement = await this.agreements.getCurrentActiveAgreementForProgram(
      franchiseId,
      dto.programId,
    );
    if (!agreement) {
      throw new ErrorException(
        "INVALID_STATE",
        `Franchise ${franchiseId} has no active agreement for program ${dto.programId} — enrolment requires a current active agreement`,
      );
    }

    const isExisting = dto.existing === true;

    if (isExisting) {
      if (!dto.previousLevel) {
        throw new ErrorException(
          "BAD_REQUEST",
          "previousLevel is required for existing students",
        );
      }
      await this.assertPreviousLevelIsBeforeCurrent(
        dto.previousLevel.levelId,
        dto.levelId,
      );
      // `marks` is the obtained score; the level's `totalMarks` is the cap.
      // Look up the previous level so we can validate against its max.
      const previousLevel = await this.levels.findById(
        dto.previousLevel.levelId,
      );
      if (
        previousLevel?.totalMarks != null &&
        dto.previousLevel.marks > previousLevel.totalMarks
      ) {
        throw new ErrorException(
          "BAD_REQUEST",
          `marks cannot exceed level's totalMarks (${previousLevel.totalMarks})`,
        );
      }
    }

    // Resolve program code
    const program = await this.catalog.findProgramById(dto.programId);
    if (!program?.code) {
      throw new ErrorException(
        "BAD_REQUEST",
        `Program ${dto.programId} has no code assigned — set Program.code before enrolling students`,
      );
    }
    const programCode = program.code;

    // Resolve franchise code (padded franchiseRoll)
    if (franchise.franchiseRoll == null) {
      throw new ErrorException(
        "BAD_REQUEST",
        `Franchise ${franchiseId} has no franchiseRoll assigned — run the entity-codes backfill first`,
      );
    }
    const franchiseRollCode = String(franchise.franchiseRoll).padStart(3, "0");

    const idIssuedNormalized = this.normalizeIdIssued(dto.idIssued);
    const idIssueDate =
      idIssuedNormalized === "Issued" ? (dto.idIssueDate ?? null) : null;
    if (idIssuedNormalized === "Issued" && !idIssueDate) {
      throw new ErrorException(
        "BAD_REQUEST",
        "idIssueDate is required when idIssued is Issued",
      );
    }

    const student = await this.transactions.run(async (t) => {
      // Allocate per-franchise student roll number
      const rollSeq = await this.counters.allocate(
        "student:franchise",
        franchiseId,
        t,
      );
      const code = buildStudentCode({
        programCode,
        franchiseRollCode,
        rollNo: rollSeq,
      });
      const rollNo = code; // keep rollNo in sync for back-compat
      
      // Auto-generate 8 character password for student/parent login
      const password = Math.random().toString(36).slice(-8);

      return this.repo.create(
        {
          franchiseId,
          programId: dto.programId,
          enrolledAgreementId: agreement.id,
          levelId: dto.levelId,
          name: dto.name,
          rollNo,
          password,
          code,
          programCode,
          franchiseCode: franchiseRollCode,
          rollSeq,
          sex: dto.sex,
          dateOfBirth: dto.dateOfBirth,
          existing: isExisting,
          fatherName: dto.fatherName ?? null,
          fatherOccupation: dto.fatherOccupation ?? null,
          fatherQualification: dto.fatherQualification ?? null,
          motherName: dto.motherName ?? null,
          motherOccupation: dto.motherOccupation ?? null,
          motherQualification: dto.motherQualification ?? null,
          residentialAddress: dto.residentialAddress ?? null,
          fatherContactNo: dto.fatherContactNo ?? null,
          motherContactNo: dto.motherContactNo ?? null,
          email: dto.email ?? null,
          standard: dto.standard ?? null,
          idIssued: idIssuedNormalized,
          idIssueDate,
          dateOfJoining:
            dto.dateOfJoining ?? new Date().toISOString().slice(0, 10),
          createdBy: franchiseeId,
        } as any,
        { transaction: t },
      );
    });

    if (isExisting && dto.previousLevel) {
      await this.progression.createCompletedWithCertificate(
        student.id,
        dto.programId,
        franchiseId,
        dto.previousLevel,
        franchiseeId,
      );
    }

    // Create initial progression row for the current/starting level
    await this.progression.createForLevel(
      student.id,
      dto.levelId,
      franchiseeId,
    );
    return student;
  }

  private normalizeIdIssued(input?: string): string {
    if (!input) return "Not Requested";
    if (input === "Not Issued") return "Not Requested";
    return input;
  }

  /**
   * Single-rule check under the denormalized model: a level is a valid
   * predecessor of `currentLevelId` iff its `nextLevelId` equals
   * `currentLevelId`. This covers BOTH same-stream chains and cross-stream
   * transitions in one comparison.
   */
  private async assertPreviousLevelIsBeforeCurrent(
    previousLevelId: number,
    currentLevelId: number,
  ): Promise<void> {
    if (previousLevelId === currentLevelId) {
      throw new ErrorException(
        "BAD_REQUEST",
        "previousLevel must be different from current level",
      );
    }
    const prev = await this.levels.findById(previousLevelId);
    if (!prev) {
      throw new ErrorException("NOT_FOUND", "Previous level not found");
    }
    if (prev.nextLevelId !== currentLevelId) {
      throw new ErrorException(
        "BAD_REQUEST",
        "previousLevel is not a valid predecessor of the current level",
      );
    }
  }
}
