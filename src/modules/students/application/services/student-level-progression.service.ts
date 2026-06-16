import { Injectable, Logger } from "@nestjs/common";
import * as path from "path";
import * as fs from "fs";
import { Transaction } from "@sequelize/core";
import { ErrorException } from "@shared/errors/error-exception";
import { EventPublisher } from "@shared/events/event-publisher";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  CertificateIssuedEvent,
  type IssuedCertificateInfo,
} from "@shared/events/domain-events.classes";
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
import { CertificateTemplateLevelRepository } from "../../../certification/infrastructure/repositories/certificate-template-level.repository";
import {
  StudentLevelCertificateRepository,
  type PendingCertificateEntry,
} from "../../infrastructure/repositories/student-level-certificate.repository";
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
    private readonly certTemplateLevels: CertificateTemplateLevelRepository,
    private readonly slcRepo: StudentLevelCertificateRepository,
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

    // Issue one historical child certificate per template attached to this
    // level. The level's pool may be empty — that's fine (no certs, no error).
    const attached = await this.certTemplateLevels.findByLevelId(prev.levelId);
    const templateIds = attached.map((a) => a.certificateTemplateId);
    const templates = templateIds.length
      ? await this.certTemplates.findActiveByIds(templateIds)
      : [];

    for (const template of templates) {
      const pdfBytes = await this.buildPdfBytesForTemplate(row, student, template);
      if (!pdfBytes) continue;
      const pdfRelPath = `certificates/progression-${row.id}-template-${template.id}.pdf`;
      const absPath = path.join(resolveProjectRoot(), "uploads", pdfRelPath);
      try {
        fs.mkdirSync(path.dirname(absPath), { recursive: true });
        fs.writeFileSync(absPath, pdfBytes);
      } catch (e) {
        this.log.warn(
          `PDF write failed for progression ${row.id} template ${template.id}: ${e}`,
        );
        continue;
      }
      await this.slcRepo.create({
        progressionId: row.id,
        certificateTemplateId: template.id,
        studentId,
        levelId: prev.levelId,
        instructorId: prev.instructorId,
        marks: prev.marks,
        certificateStatus: "ISSUED",
        certificateRequestDate: completedAtDate,
        certificateIssuedAt: completedAtDate,
        certificatePdfPath: pdfRelPath,
        certificateDispatchStatus: prev.previousCertificateDispatched
          ? "DISPATCHED"
          : "NOT_DISPATCHED",
        certificateDispatchedAt: prev.previousCertificateDispatched
          ? completedAtDate
          : null,
        createdBy,
        updatedBy: null,
      } as any);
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
    return this.slcRepo.listCertificatesForFranchise(franchiseId, query);
  }

  listCertificatesForStudent(
    studentId: number,
    franchiseId: string,
    query: ListQueryDto,
  ) {
    return this.slcRepo.listCertificatesForStudent(
      studentId,
      franchiseId,
      query,
    );
  }

  listCertificatesForStudentAdmin(studentId: number, query: ListQueryDto) {
    return this.slcRepo.listCertificatesForStudentAdmin(studentId, query);
  }

  listCertificatesForAdmin(query: ListQueryDto) {
    return this.slcRepo.listCertificatesForAdmin(query);
  }

  listCertificateSummariesForAdmin(query: ListQueryDto) {
    return this.slcRepo.listCertificateSummariesForAdmin(query);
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

    // Create one PENDING child certificate per template attached to each level.
    const levelIds = [...new Set(entries.map((e) => e.levelId))];
    const templatesByLevel = new Map<number, number[]>();
    for (const levelId of levelIds) {
      const attached = await this.certTemplateLevels.findByLevelId(levelId);
      templatesByLevel.set(
        levelId,
        attached.map((a) => a.certificateTemplateId),
      );
    }

    const requestDate = new Date();
    const childEntries: PendingCertificateEntry[] = [];
    for (const e of entries) {
      const templateIds = templatesByLevel.get(e.levelId) ?? [];
      if (!templateIds.length) continue;
      const prog = await this.repo.findByStudentAndLevel(e.studentId, e.levelId);
      if (!prog) continue;
      for (const templateId of templateIds) {
        childEntries.push({
          progressionId: prog.id,
          certificateTemplateId: templateId,
          studentId: e.studentId,
          levelId: e.levelId,
          instructorId: e.instructorId,
          marks: e.marksObtained,
          requestDate,
          createdBy: franchiseeId,
        });
      }
    }
    await this.slcRepo.bulkUpsertPending(childEntries, opts);

    return this.slcRepo.listCertificatesForFranchise(franchiseId, {});
  }

  async approveCertificate(
    progressionId: number,
    adminId: number,
    targetOrderId?: number,
  ) {
    const row = await this.repo.findById(progressionId);
    if (!row) throw new ErrorException("NOT_FOUND", "Progression not found");

    const student = await this.studentsFacade.findById(row.studentId);
    if (!student) throw new ErrorException("NOT_FOUND", "Student not found");

    // Issue every PENDING certificate attached to this level (one per template).
    const childCerts = await this.slcRepo.findByProgressionId(progressionId);
    const pending = childCerts.filter((c) => c.certificateStatus === "PENDING");
    if (!pending.length) {
      throw new ErrorException(
        "INVALID_STATE",
        "No pending certificates for this progression",
      );
    }

    const issued: IssuedCertificateInfo[] = [];
    for (const cert of pending) {
      const template =
        (cert as any).template ??
        (await this.certTemplates.findById(cert.certificateTemplateId));
      if (!template || !(template as any).isActive) continue;

      const pdfBytes = await this.buildPdfBytesForTemplate(
        row,
        student,
        template,
      );
      if (!pdfBytes) continue;

      const pdfRelPath = `certificates/progression-${progressionId}-template-${cert.certificateTemplateId}.pdf`;
      const absPath = path.join(resolveProjectRoot(), "uploads", pdfRelPath);
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, pdfBytes);

      await this.slcRepo.setCertificateIssued(cert.id, pdfRelPath, adminId);
      issued.push({
        certificateId: cert.id,
        templateName: (template as any).name ?? "",
        pdfBuffer: Buffer.from(pdfBytes),
      });
    }

    if (!issued.length) {
      throw new ErrorException(
        "INTERNAL",
        "No certificates could be issued (templates inactive or render failed)",
      );
    }

    // Level completion is per-progression — advance the student once.
    await this.advanceStudentAfterCertificate(
      row.studentId,
      row.levelId,
      student.programId,
      adminId,
    );

    // One issuance event per progression carrying all newly-issued certs, so the
    // student/franchisee receive a single email with every certificate attached.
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
      issued,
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

    return this.slcRepo.findByProgressionId(progressionId);
  }

  async rejectCertificate(certId: number, reason: string, adminId: number) {
    const cert = await this.slcRepo.findById(certId);
    if (!cert) throw new ErrorException("NOT_FOUND", "Certificate not found");
    if (cert.certificateStatus !== "PENDING") {
      throw new ErrorException(
        "INVALID_STATE",
        "Certificate is not in Pending state",
      );
    }
    await this.slcRepo.setCertificateRejected(certId, reason, adminId);
    return this.slcRepo.findById(certId);
  }

  async buildCertificatePdfBuffer(
    certId: number,
    expectedFranchiseId?: string,
  ): Promise<Uint8Array> {
    const cert = await this.slcRepo.findByIdWithDetails(certId);
    if (!cert) throw new ErrorException("NOT_FOUND", "Certificate not found");

    const student = await this.studentsFacade.findById(cert.studentId);
    if (!student) throw new ErrorException("NOT_FOUND", "Student not found");
    if (expectedFranchiseId && student.franchiseId !== expectedFranchiseId) {
      throw new ErrorException("NOT_FOUND", "Certificate not found");
    }

    const template =
      (cert as any).template ??
      (await this.certTemplates.findById(cert.certificateTemplateId));
    if (!template)
      throw new ErrorException("NOT_FOUND", "Certificate template not found");

    const progRow = await this.repo.findById(cert.progressionId);
    const pdfBytes = await this.buildPdfBytesForTemplate(
      progRow,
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

  private async buildPdfBytesForTemplate(
    row: Awaited<ReturnType<StudentLevelProgressionRepository["findById"]>>,
    student: {
      name: string;
      franchiseId: string;
      programId: number;
      levelId: number;
      email?: string | null;
    },
    template: {
      templatePdfPath: string;
      fieldCoordinates: Record<string, unknown>;
    },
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

    return this.pdfRenderer.render({
      templatePdfPath: template.templatePdfPath,
      fieldCoordinates: template.fieldCoordinates as Record<string, any>,
      fields,
      franchiseeSignaturePath: franchiseeRaw?.franchiseeSignature ?? null,
    });
  }
}
