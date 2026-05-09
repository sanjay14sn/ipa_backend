import { Injectable, Logger } from "@nestjs/common";
import { CertificateRepository } from "../../infrastructure/repositories/certificate.repository";
import { CertificateTemplateRepository } from "../../infrastructure/repositories/certificate-template.repository";
import { CertificateMapper } from "../../infrastructure/mappers/certificate.mapper";
import {
  CertificateNotFoundError,
  CertificateTemplateNotFoundError,
  CertificateIneligibleInstructorError,
  CertificateStudentMismatchError,
  CertificatePdfGenerationError,
} from "../../certification.errors";
import { EventPublisher } from "@shared/events/event-publisher";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { CertificateIssuedEvent } from "@shared/events/domain-events.classes";
import { StudentsReadFacade } from "@students/application/facades/students-read.facade";
import { CITrainingReadFacade } from "@ci-training/application/services/ci-training-read.facade";
import { FranchiseeRepository } from "@partner-identity/infrastructure/repositories/franchisee.repository";
import { LevelRepository } from "@academic-catalog/infrastructure/repositories/level.repository";
import { StreamTransitionRepository } from "@academic-catalog/infrastructure/repositories/stream-transition.repository";
import { StudentRepository } from "@students/infrastructure/repositories/student.repository";
import { BulkCertificateRequestDto } from "../dto/bulk-certificate-request.dto";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import * as path from "path";
import * as fs from "fs";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { resolveProjectRoot } from "@infra/paths/project-root";

@Injectable()
export class CertificateIssuanceService {
  private readonly log = new Logger(CertificateIssuanceService.name);

  constructor(
    private readonly certificates: CertificateRepository,
    private readonly templates: CertificateTemplateRepository,
    private readonly students: StudentsReadFacade,
    private readonly ciTrainingReads: CITrainingReadFacade,
    private readonly events: EventPublisher,
    private readonly franchisees: FranchiseeRepository,
    private readonly levels: LevelRepository,
    private readonly streamTransitions: StreamTransitionRepository,
    private readonly studentRepository: StudentRepository,
  ) {}

  listForFranchise(franchiseId: string, query: ListQueryDto = {}) {
    return this.certificates.listForFranchise(franchiseId, query);
  }

  listForStudentInFranchise(
    studentId: number,
    franchiseId: string,
    query: ListQueryDto = {},
  ) {
    return this.certificates.listForStudentInFranchise(
      studentId,
      franchiseId,
      query,
    );
  }

  listForAdmin(query: ListQueryDto = {}) {
    return this.certificates.listForAdmin(query);
  }

  async bulkRequestCertificate(
    franchiseeId: number,
    franchiseId: string,
    dto: BulkCertificateRequestDto,
  ) {
    const eligible = await this.ciTrainingReads.listEligibleForCertificate(
      franchiseId,
      [dto.levelId],
      dto.programId,
    );
    if (!eligible.some((ci) => ci.id === dto.courseInstructorId)) {
      throw new CertificateIneligibleInstructorError();
    }

    const today = new Date().toISOString().slice(0, 10);

    const studentViews = await Promise.all(
      dto.students.map((entry) =>
        this.students.findByIdForFranchise(entry.studentId, franchiseId),
      ),
    );

    const mismatch = studentViews.some(
      (v, i) =>
        !v || v.programId !== dto.programId || v.levelId !== dto.levelId,
    );
    if (mismatch) throw new CertificateStudentMismatchError();

    const inputs = dto.students.map((entry, i) => ({
      studentId: entry.studentId,
      instructorId: dto.courseInstructorId,
      franchiseId,
      programId: dto.programId,
      levelId: dto.levelId,
      requestDate: today,
      marksObtained: entry.marksObtained ?? null,
      totalMarks: entry.totalMarks ?? null,
      status: "Pending" as const,
      createdBy: franchiseeId,
    }));

    return this.certificates.createBulk(inputs as any);
  }

  async approveCertificate(id: number, adminId: number) {
    const record = await this.certificates.findById(id);
    if (!record) throw new CertificateNotFoundError();

    const student = await this.students.findById(record.studentId);
    if (
      !student ||
      student.programId !== record.programId ||
      student.levelId !== record.levelId
    ) {
      throw new CertificateStudentMismatchError();
    }

    const template = await this.templates.findActiveByProgram(record.programId);
    if (!template) throw new CertificateTemplateNotFoundError();

    const pdfBytes = await this.buildPdfBytes(id, template);
    if (!pdfBytes) throw new CertificatePdfGenerationError();

    const entity = CertificateMapper.toDomain(record);
    const approved = entity.approve(adminId);
    await this.certificates.update(
      { id } as any,
      approved.toApprovalPatch() as any,
    );
    await this.advanceStudentAfterCertificate(
      record.studentId,
      record.levelId,
      record.programId,
      adminId,
    );

    const event = new CertificateIssuedEvent(
      id,
      record.studentId,
      student?.name ?? "",
      student?.email ?? null,
      record.franchiseId,
      record.createdBy,
      record.programId,
      record.levelId,
      approved.toProps().issueDate!,
      Buffer.from(pdfBytes),
    );

    try {
      await this.events.publish(
        DomainEvent.CERTIFICATION_CERTIFICATE_ISSUED,
        event,
      );
    } catch (e) {
      this.log.warn(
        `certificate-issued event failed for certificate ${id}: ${e}`,
      );
    }

    return this.certificates.findById(id);
  }

  private async advanceStudentAfterCertificate(
    studentId: number,
    completedLevelId: number,
    programId: number,
    adminId: number,
  ): Promise<void> {
    const completedLevel = await this.levels.findById(completedLevelId);
    if (!completedLevel) return;

    const nextInStream = await this.levels.findNextAfterDisplayOrder(
      completedLevel.streamId,
      programId,
    );
    if (nextInStream) {
      await this.studentRepository.updateLevel(
        studentId,
        nextInStream.id,
        adminId,
      );
      return;
    }

    const transition = await this.streamTransitions.findOneForProgramFromStream(
      programId,
      completedLevel.streamId,
    );
    if (!transition) return;

    const transitionLevel = await this.levels.findByStreamProgramDisplayOrder(
      transition.toStreamId,
      programId,
      transition.toLevelDisplayOrder,
    );
    if (!transitionLevel) return;

    console.log("AASDSDASD", transitionLevel);

    await this.studentRepository.updateLevel(
      studentId,
      transitionLevel.id,
      adminId,
    );
  }

  async buildCertificatePdfBuffer(
    id: number,
    expectedFranchiseId?: string,
  ): Promise<Uint8Array> {
    const record = await this.certificates.findById(id);
    if (!record) throw new CertificateNotFoundError();

    if (expectedFranchiseId && record.franchiseId !== expectedFranchiseId) {
      throw new CertificateNotFoundError();
    }

    const template = await this.templates.findActiveByProgram(record.programId);
    if (!template) throw new CertificateTemplateNotFoundError();

    const pdfBytes = await this.buildPdfBytes(id, template);
    if (!pdfBytes) throw new CertificatePdfGenerationError();

    return pdfBytes;
  }

  async rejectCertificate(id: number, reason: string, adminId: number) {
    const record = await this.certificates.findById(id);
    if (!record) throw new CertificateNotFoundError();
    const entity = CertificateMapper.toDomain(record);
    const rejected = entity.reject(reason, adminId);
    await this.certificates.update(
      { id } as any,
      rejected.toRejectionPatch() as any,
    );
    return this.certificates.findById(id);
  }

  private async buildPdfBytes(
    certificateId: number,
    template: Awaited<
      ReturnType<CertificateTemplateRepository["findActiveByProgram"]>
    >,
  ): Promise<Uint8Array | null> {
    try {
      const record = await this.certificates.findByIdWithDetails(certificateId);
      if (!record) return null;

      const r = record as any;
      const franchisee = await this.franchisees.findById(record.createdBy);
      const franchiseeRaw = franchisee?.get({ plain: true }) as
        | { name?: string }
        | undefined;

      const fields: Record<string, string> = {
        student_name: r.student?.name ?? "",
        student_level: r.level?.name ?? "",
        student_program: r.program?.name ?? "",
        franchise_name: r.franchise?.name ?? "",
        year: String(new Date().getFullYear()),
        franchisee: franchiseeRaw?.name ?? "",
      };

      const templatePath = path.isAbsolute(template!.templatePdfPath)
        ? template!.templatePdfPath
        : path.join(resolveProjectRoot(), "uploads", template!.templatePdfPath);
      const basePdfBytes = fs.readFileSync(templatePath);
      const pdfDoc = await PDFDocument.load(basePdfBytes);
      const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const coords = template!.fieldCoordinates as Record<string, any>;
      const pages = pdfDoc.getPages();

      for (const [key, coord] of Object.entries(coords)) {
        const text = fields[key] ?? "";
        const rect: number[] | undefined = coord.rect;
        const size: number = coord.size ?? 13;
        const pageIndex = (coord.page ?? 1) - 1;
        const page = pages[pageIndex] ?? pages[0];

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
      this.log.warn(
        `PDF generation failed for certificate ${certificateId}: ${e}`,
      );
      return null;
    }
  }
}
