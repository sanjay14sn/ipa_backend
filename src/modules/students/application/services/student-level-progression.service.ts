import { Injectable, Logger } from "@nestjs/common";
import * as path from "path";
import * as fs from "fs";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { Resvg } from "@resvg/resvg-js";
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
    try {
      const level = await this.levels.findById(row!.levelId);
      const franchisee = await this.franchisees.findById(row!.createdBy);
      const franchise = await this.franchises.findById(
        student.franchiseId as any,
      );
      const stream = level
        ? await this.streams.findById(level.streamId)
        : null;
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

      const templatePath = path.isAbsolute(template!.templatePdfPath)
        ? template!.templatePdfPath
        : path.join(resolveProjectRoot(), "uploads", template!.templatePdfPath);
      const basePdfBytes = fs.readFileSync(templatePath);
      const pdfDoc = await PDFDocument.load(basePdfBytes);
      const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const coords = template!.fieldCoordinates as Record<string, any>;
      const pages = pdfDoc.getPages();

      const signaturePng = await this.renderFranchiseeSignaturePng(
        franchiseeRaw?.franchiseeSignature ?? null,
      );

      for (const [key, coord] of Object.entries(coords)) {
        const rect: number[] | undefined = coord.rect;
        const size: number = coord.size ?? 13;
        const pageIndex = (coord.page ?? 1) - 1;
        const page = pages[pageIndex] ?? pages[0];

        if (key === "franchisee") {
          if (!signaturePng || !rect || rect.length < 4) continue;
          const rectWidth = rect[2] - rect[0];
          const rectHeight = rect[3] - rect[1];
          const png = await pdfDoc.embedPng(signaturePng);
          const aspect = png.width / png.height;
          // Admins typically size the rect for a single line of text. A
          // signature needs to render visibly larger (like a handwritten
          // signature above the line), so target ~3x rect height with a
          // floor for tiny rects, and cap the width so wide typed
          // signatures don't bleed across the page.
          const targetHeight = Math.max(rectHeight * 3, 36);
          const maxWidth = Math.max(rectWidth * 2.5, 180);
          let drawH = targetHeight;
          let drawW = drawH * aspect;
          if (drawW > maxWidth) {
            drawW = maxWidth;
            drawH = drawW / aspect;
          }
          const rectCenterX = (rect[0] + rect[2]) / 2;
          const x = rectCenterX - drawW / 2;
          const y = rect[1];
          page.drawImage(png, { x, y, width: drawW, height: drawH });
          continue;
        }

        const text = fields[key] ?? "";
        let x: number;
        let y: number;
        if (rect && rect.length >= 4) {
          const textWidth = font.widthOfTextAtSize(text, size);
          const rectWidth = rect[2] - rect[0];
          x = rect[0] + (rectWidth - textWidth) / 2;
          const textHeight = font.heightAtSize(size);
          const rectHeight = rect[3] - rect[1];
          y = rect[1] + (rectHeight - textHeight) / 2;
        } else {
          x = coord.x ?? 0;
          y = coord.y ?? 0;
        }
        page.drawText(text, { x, y, size, font, color: rgb(0, 0, 0) });
      }
      return await pdfDoc.save();
    } catch (e) {
      this.log.warn(`PDF generation failed for progression ${row!.id}: ${e}`);
      return null;
    }
  }

  private async renderFranchiseeSignaturePng(
    relPath: string | null,
  ): Promise<Buffer | null> {
    if (!relPath) return null;
    const abs = path.isAbsolute(relPath)
      ? relPath
      : path.join(resolveProjectRoot(), "uploads", relPath);
    try {
      if (!fs.existsSync(abs)) return null;
      const svg = fs.readFileSync(abs, "utf-8");
      const png = new Resvg(svg, { fitTo: { mode: "width", value: 512 } })
        .render()
        .asPng();
      return Buffer.from(png);
    } catch (e) {
      this.log.warn(`Signature rasterization failed (${abs}): ${e}`);
      return null;
    }
  }
}
