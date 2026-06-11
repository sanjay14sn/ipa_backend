import { Injectable, Logger } from "@nestjs/common";
import * as path from "path";
import * as fs from "fs";
import { Transaction } from "@sequelize/core";
import { ErrorException } from "@shared/errors/error-exception";
import { EventPublisher } from "@shared/events/event-publisher";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { CertificateIssuedEvent } from "@shared/events/domain-events.classes";
import { resolveProjectRoot } from "@infra/paths/project-root";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { StudentLevelProgressionRepository } from "../../infrastructure/repositories/student-level-progression.repository";
import { StudentLevelProgressionStatus } from "../../infrastructure/persistence/student-level-progression.model";
import { StudentsReadFacade } from "../facades/students-read.facade";
import { StudentRepository } from "../../infrastructure/repositories/student.repository";
import { LevelRepository } from "../../../academic-catalog/infrastructure/repositories/level.repository";
import { StreamTransitionRepository } from "../../../academic-catalog/infrastructure/repositories/stream-transition.repository";
import { StreamRepository } from "../../../academic-catalog/infrastructure/repositories/stream.repository";
import { FranchiseeRepository } from "../../../partner-identity/infrastructure/repositories/franchisee.repository";
import { FranchiseRepository } from "../../../franchise-network/infrastructure/repositories/franchise.repository";
import { CertificateTemplateRepository } from "../../../certification/infrastructure/repositories/certificate-template.repository";
import { CertificatePdfRendererService } from "../../../certification/application/services/certificate-pdf-renderer.service";

@Injectable()
export class StudentLevelProgressionService {
  private readonly log = new Logger(StudentLevelProgressionService.name);

  constructor(
    private readonly repo: StudentLevelProgressionRepository,
    private readonly studentsFacade: StudentsReadFacade,
    private readonly studentRepo: StudentRepository,
    private readonly levels: LevelRepository,
    private readonly streamTransitions: StreamTransitionRepository,
    private readonly streams: StreamRepository,
    private readonly franchisees: FranchiseeRepository,
    private readonly franchises: FranchiseRepository,
    private readonly certTemplates: CertificateTemplateRepository,
    private readonly pdfRenderer: CertificatePdfRendererService,
    private readonly events: EventPublisher,
  ) {}

  // ── Progression lifecycle ───────────────────────────────────────────────────

  listByStudent(studentId: number) {
    return this.repo.findAllByStudent(studentId);
  }

  getCurrent(studentId: number, levelId: number) {
    return this.repo.findByStudentAndLevel(studentId, levelId);
  }

  async createForLevel(studentId: number, levelId: number, createdBy: number) {
    const existing = await this.repo.findByStudentAndLevel(studentId, levelId);
    if (existing) return existing;
    return this.repo.create({
      studentId,
      levelId,
      status: "ENROLLED",
      marks: null,
      instructorId: null,
      materialsOrdered: false,
      materialsOrderedAt: null,
      completedAt: null,
      certificateStatus: "NONE",
      certificateRequestDate: null,
      certificateIssuedAt: null,
      certificatePdfPath: null,
      rejectionReason: null,
      createdBy,
      updatedBy: null,
    } as any);
  }

  /**
   * Create a historical COMPLETED progression row for a student transferring in with
   * prior level history, and immediately issue the certificate PDF for it.
   *
   * Used by the existing-student enrollment flow. Does NOT advance the student's
   * current level — the caller is responsible for setting `student.levelId` to the
   * new current level and creating its ENROLLED progression row separately.
   */
  async createCompletedWithCertificate(
    studentId: number,
    programId: number,
    franchiseId: string,
    prev: {
      levelId: number;
      marks: number;
      completedAt: string;
      instructorId: number;
      materialsOrdered?: boolean;
      previousCertificateDispatched?: boolean;
    },
    createdBy: number,
  ) {
    const duplicate = await this.repo.findByStudentAndLevel(
      studentId,
      prev.levelId,
    );
    if (duplicate) {
      throw new ErrorException(
        "CONFLICT",
        `Progression already exists for student ${studentId} at level ${prev.levelId}`,
      );
    }

    const completedAtDate = new Date(prev.completedAt);
    const row = await this.repo.create({
      studentId,
      levelId: prev.levelId,
      status: "COMPLETED",
      marks: prev.marks,
      instructorId: prev.instructorId,
      materialsOrdered: prev.materialsOrdered ?? false,
      materialsOrderedAt: null,
      completedAt: completedAtDate,
      certificateStatus: "NONE",
      certificateRequestDate: null,
      certificateIssuedAt: null,
      certificatePdfPath: null,
      rejectionReason: null,
      createdBy,
      updatedBy: null,
    } as any);

    const student = await this.studentsFacade.findById(studentId);
    if (!student) {
      await this.repo.destroy({ id: row.id } as any);
      throw new ErrorException("NOT_FOUND", "Student not found");
    }

    const template = await this.certTemplates.findActiveByProgram(programId);
    if (!template) {
      await this.repo.destroy({ id: row.id } as any);
      throw new ErrorException("NOT_FOUND", "Certificate template not found");
    }

    const reloaded = await this.repo.findById(row.id);
    const pdfBytes = await this.buildPdfBytesForProgression(
      reloaded,
      student,
      template,
    );
    if (!pdfBytes) {
      await this.repo.destroy({ id: row.id } as any);
      throw new ErrorException("INTERNAL", "PDF generation failed");
    }

    const pdfRelPath = `certificates/progression-${row.id}.pdf`;
    const absPath = path.join(resolveProjectRoot(), "uploads", pdfRelPath);
    try {
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, pdfBytes);
    } catch (e) {
      await this.repo.destroy({ id: row.id } as any);
      this.log.warn(`PDF write failed for progression ${row.id}: ${e}`);
      throw new ErrorException("INTERNAL", "PDF write failed");
    }

    await this.repo.setCertificateIssued(
      row.id,
      pdfRelPath,
      createdBy,
      completedAtDate,
    );

    if (prev.previousCertificateDispatched) {
      await this.repo.update(
        { id: row.id } as any,
        {
          certificateDispatchStatus: "DISPATCHED",
          certificateDispatchedAt: completedAtDate,
        } as any,
      );
    }

    return this.repo.findById(row.id);
  }

  async updateMarksAndStatus(
    progressionId: number,
    dto: {
      status?: StudentLevelProgressionStatus;
      marks?: number | null;
      updatedBy: number;
    },
  ) {
    const row = await this.repo.findById(progressionId);
    if (!row) throw new ErrorException("NOT_FOUND", "Progression not found");
    const newStatus =
      dto.status ?? (row.status as StudentLevelProgressionStatus);
    const completedAt =
      newStatus === "COMPLETED" && row.status !== "COMPLETED"
        ? new Date()
        : row.completedAt;
    await this.repo.updateStatus(progressionId, newStatus, {
      marks: dto.marks !== undefined ? dto.marks : row.marks,
      completedAt,
      updatedBy: dto.updatedBy,
    });
    return this.repo.findById(progressionId);
  }

  async setMaterialsOrdered(
    pairs: Array<{ studentId: number; levelId: number }>,
  ) {
    if (!pairs.length) return;
    await this.repo.setMaterialsOrdered(
      pairs.map((p) => p.studentId),
      pairs.map((p) => p.levelId),
    );
  }

  // ── Certificate workflow ────────────────────────────────────────────────────

  listCertificatesForFranchise(franchiseId: string, query: ListQueryDto) {
    return this.repo.listCertificatesForFranchise(franchiseId, query);
  }

  listCertificatesForStudent(
    studentId: number,
    franchiseId: string,
    query: ListQueryDto,
  ) {
    return this.repo.listCertificatesForStudent(studentId, franchiseId, query);
  }

  listCertificatesForStudentAdmin(studentId: number, query: ListQueryDto) {
    return this.repo.listCertificatesForStudentAdmin(studentId, query);
  }

  listCertificatesForAdmin(query: ListQueryDto) {
    return this.repo.listCertificatesForAdmin(query);
  }

  listCertificateSummariesForAdmin(query: ListQueryDto) {
    return this.repo.listCertificateSummariesForAdmin(query);
  }

  async bulkRequestCertificate(
    franchiseeId: number,
    franchiseId: string,
    dto: {
      groups: Array<{
        programId: number;
        levelId: number;
        courseInstructorId: number;
        students: Array<{
          studentId: number;
          marksObtained?: number;
          completionDate: string;
        }>;
      }>;
    },
    opts?: { transaction?: Transaction },
  ) {
    const entries = dto.groups.flatMap((g) =>
      g.students.map((s) => ({
        studentId: s.studentId,
        levelId: g.levelId,
        instructorId: g.courseInstructorId,
        marksObtained: s.marksObtained ?? null,
        updatedBy: franchiseeId,
        completedAt: new Date(s.completionDate),
      })),
    );
    await this.repo.bulkSetCertificatePending(entries, opts);
    return this.repo.listCertificatesForFranchise(franchiseId, {});
  }

  async approveCertificate(
    progressionId: number,
    adminId: number,
    targetOrderId?: number,
  ) {
    const row = await this.repo.findById(progressionId);
    if (!row) throw new ErrorException("NOT_FOUND", "Progression not found");
    if (row.certificateStatus !== "PENDING") {
      throw new ErrorException(
        "INVALID_STATE",
        "Certificate is not in Pending state",
      );
    }

    const student = await this.studentsFacade.findById(row.studentId);
    if (!student) throw new ErrorException("NOT_FOUND", "Student not found");

    const template = await this.certTemplates.findActiveByProgram(
      student.programId,
    );
    if (!template)
      throw new ErrorException("NOT_FOUND", "Certificate template not found");

    const pdfBytes = await this.buildPdfBytesForProgression(
      row,
      student,
      template,
    );
    if (!pdfBytes)
      throw new ErrorException("INTERNAL", "PDF generation failed");

    const pdfRelPath = `certificates/progression-${progressionId}.pdf`;
    const absPath = path.join(resolveProjectRoot(), "uploads", pdfRelPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, pdfBytes);

    await this.repo.setCertificateIssued(progressionId, pdfRelPath, adminId);
    await this.advanceStudentAfterCertificate(
      row.studentId,
      row.levelId,
      student.programId,
      adminId,
    );

    const issueDate = new Date().toISOString().slice(0, 10);
    const event = new CertificateIssuedEvent(
      progressionId,
      row.studentId,
      student.name ?? "",
      student.email ?? null,
      student.franchiseId,
      row.createdBy,
      student.programId,
      row.levelId,
      issueDate,
      Buffer.from(pdfBytes),
      targetOrderId,
      row.marks ?? null,
    );
    try {
      await this.events.publish(
        DomainEvent.CERTIFICATION_CERTIFICATE_ISSUED,
        event,
      );
    } catch (e) {
      this.log.warn(
        `certificate-issued event failed for progression ${progressionId}: ${e}`,
      );
    }

    return this.repo.findById(progressionId);
  }

  async rejectCertificate(
    progressionId: number,
    reason: string,
    adminId: number,
  ) {
    const row = await this.repo.findById(progressionId);
    if (!row) throw new ErrorException("NOT_FOUND", "Progression not found");
    if (row.certificateStatus !== "PENDING") {
      throw new ErrorException(
        "INVALID_STATE",
        "Certificate is not in Pending state",
      );
    }
    await this.repo.setCertificateRejected(progressionId, reason, adminId);
    return this.repo.findById(progressionId);
  }

  async buildCertificatePdfBuffer(
    progressionId: number,
    expectedFranchiseId?: string,
  ): Promise<Uint8Array> {
    const row = await this.repo.findById(progressionId);
    if (!row) throw new ErrorException("NOT_FOUND", "Progression not found");

    const student = await this.studentsFacade.findById(row.studentId);
    if (!student) throw new ErrorException("NOT_FOUND", "Student not found");
    if (expectedFranchiseId && student.franchiseId !== expectedFranchiseId) {
      throw new ErrorException("NOT_FOUND", "Progression not found");
    }

    const template = await this.certTemplates.findActiveByProgram(
      student.programId,
    );
    if (!template)
      throw new ErrorException("NOT_FOUND", "Certificate template not found");

    const pdfBytes = await this.buildPdfBytesForProgression(
      row,
      student,
      template,
    );
    if (!pdfBytes)
      throw new ErrorException("INTERNAL", "PDF generation failed");
    return pdfBytes;
  }

  private async advanceStudentAfterCertificate(
    studentId: number,
    completedLevelId: number,
    _programId: number,
    adminId: number,
  ): Promise<void> {
    // Direct lookup via the denormalized chain — covers both same-stream
    // progression and cross-stream transitions in one read. `null` means
    // the student has reached the terminal level of their pathway.
    const completedLevel = await this.levels.findById(completedLevelId);
    if (!completedLevel?.nextLevelId) {
      await this.studentRepo.markCompleted(studentId, adminId);
      return;
    }

    const nextLevelId = completedLevel.nextLevelId;
    await this.studentRepo.updateLevel(studentId, nextLevelId, adminId);
    // Create a fresh progression row for the next level so the student's
    // certificate history (completed level) and new enrollment are separate rows.
    await this.createForLevel(studentId, nextLevelId, adminId);
  }

  private async buildPdfBytesForProgression(
    row: Awaited<ReturnType<StudentLevelProgressionRepository["findById"]>>,
    student: {
      name: string;
      franchiseId: string;
      programId: number;
      levelId: number;
      email?: string | null;
    },
    template: Awaited<
      ReturnType<CertificateTemplateRepository["findActiveByProgram"]>
    >,
  ): Promise<Uint8Array | null> {
    const level = await this.levels.findById(row!.levelId);
    const franchisee = await this.franchisees.findById(row!.createdBy);
    const franchise = await this.franchises.findById(
      student.franchiseId as any,
    );
    const stream = level ? await this.streams.findById(level.streamId) : null;
    const franchiseeRaw = franchisee?.get({ plain: true }) as
      | { name?: string; franchiseeSignature?: string | null }
      | undefined;
    const franchiseRaw = franchise?.get({ plain: true }) as
      | { name?: string }
      | undefined;

    const fields: Record<string, string> = {
      student_name: student.name ?? "",
      student_level: level ? String(level.displayOrder) : "",
      student_program: stream?.name ?? "",
      franchise_name: franchiseRaw?.name ?? student.franchiseId,
      year: String(new Date().getFullYear()),
    };

    const levelBytes = await this.pdfRenderer.render({
      templatePdfPath: template!.templatePdfPath,
      fieldCoordinates: template!.fieldCoordinates as Record<string, any>,
      fields,
      franchiseeSignaturePath: franchiseeRaw?.franchiseeSignature ?? null,
    });
    if (!levelBytes) return levelBytes;

    // Stream completion is coupled to the last level: when this level closes
    // its stream and a stream template exists, the certificate becomes a
    // two-page document — level cert page 1, stream completion page 2. One
    // artifact for viewing, the issuance email, and dispatch; no separate
    // tracking. Never fails the level certificate.
    try {
      const streamBytes = await this.buildStreamCompletionPage(
        level,
        stream,
        student,
        franchiseeRaw,
        franchiseRaw,
      );
      if (streamBytes) {
        return await this.pdfRenderer.concat([levelBytes, streamBytes]);
      }
    } catch (e) {
      this.log.warn(
        `stream completion page failed for progression ${row!.id}: ${e}`,
      );
    }
    return levelBytes;
  }

  /**
   * Renders the stream completion certificate page when `level` is the last
   * level of its stream (nextLevelId null, or the next level belongs to a
   * different stream) and an active stream template exists. Returns null
   * otherwise (mid-stream level, or no template uploaded yet — uploading the
   * template later heals automatically because PDFs re-render on view).
   */
  private async buildStreamCompletionPage(
    level: { id: number; streamId: number; nextLevelId: number | null } | null,
    stream: { name?: string } | null,
    student: { name?: string | null; franchiseId: string },
    franchiseeRaw:
      | { name?: string; franchiseeSignature?: string | null }
      | undefined,
    franchiseRaw: { name?: string } | undefined,
  ): Promise<Uint8Array | null> {
    if (!level) return null;
    let isLastOfStream = level.nextLevelId == null;
    if (!isLastOfStream) {
      const next = await this.levels.findById(level.nextLevelId!);
      isLastOfStream = !next || (next as any).streamId !== level.streamId;
    }
    if (!isLastOfStream) return null;

    const streamTemplate = await this.certTemplates.findActiveByStream(
      level.streamId,
    );
    if (!streamTemplate) return null;

    const streamName = stream?.name ?? "";
    const fields: Record<string, string> = {
      student_name: student.name ?? "",
      student_stream: streamName,
      student_program: streamName,
      franchise_name: franchiseRaw?.name ?? student.franchiseId,
      year: String(new Date().getFullYear()),
    };
    return this.pdfRenderer.render({
      templatePdfPath: streamTemplate.templatePdfPath,
      fieldCoordinates: streamTemplate.fieldCoordinates as Record<string, any>,
      fields,
      franchiseeSignaturePath: franchiseeRaw?.franchiseeSignature ?? null,
    });
  }
}
