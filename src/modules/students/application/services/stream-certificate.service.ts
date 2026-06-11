import { Injectable, Logger } from "@nestjs/common";
import * as path from "path";
import * as fs from "fs";
import { ErrorException } from "@shared/errors/error-exception";
import { EventPublisher } from "@shared/events/event-publisher";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { StreamCertificateIssuedEvent } from "@shared/events/domain-events.classes";
import { resolveProjectRoot } from "@infra/paths/project-root";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { StudentStreamCertificationRepository } from "../../../certification/infrastructure/repositories/student-stream-certification.repository";
import { CertificateTemplateRepository } from "../../../certification/infrastructure/repositories/certificate-template.repository";
import { CertificatePdfRendererService } from "../../../certification/application/services/certificate-pdf-renderer.service";
import { LevelRepository } from "../../../academic-catalog/infrastructure/repositories/level.repository";
import { StreamRepository } from "../../../academic-catalog/infrastructure/repositories/stream.repository";
import { FranchiseeRepository } from "../../../partner-identity/infrastructure/repositories/franchisee.repository";
import { FranchiseRepository } from "../../../franchise-network/infrastructure/repositories/franchise.repository";
import { StudentsReadFacade } from "../facades/students-read.facade";

@Injectable()
export class StreamCertificateService {
  private readonly log = new Logger(StreamCertificateService.name);

  constructor(
    private readonly repo: StudentStreamCertificationRepository,
    private readonly certTemplates: CertificateTemplateRepository,
    private readonly pdfRenderer: CertificatePdfRendererService,
    private readonly levels: LevelRepository,
    private readonly streams: StreamRepository,
    private readonly franchisees: FranchiseeRepository,
    private readonly franchises: FranchiseRepository,
    private readonly studentsFacade: StudentsReadFacade,
    private readonly events: EventPublisher,
  ) {}

  async onLevelCertificateIssued(input: {
    studentId: number;
    completedLevelId: number;
    programId: number;
    franchiseId: string;
    requestedBy: number;
    actorId: number;
  }) {
    const completedLevel = await this.levels.findById(input.completedLevelId);
    if (!completedLevel) return null;
    const next = completedLevel.nextLevelId
      ? await this.levels.findById(completedLevel.nextLevelId)
      : null;
    const streamCompleted =
      !next || next.streamId !== completedLevel.streamId;
    if (!streamCompleted) return null;

    let row = await this.repo.findByStudentAndStream(
      input.studentId,
      completedLevel.streamId,
    );
    if (row?.certificateStatus === "ISSUED") return row;
    if (!row) {
      row = await this.repo.create({
        studentId: input.studentId,
        streamId: completedLevel.streamId,
        programId: input.programId,
        franchiseId: input.franchiseId,
        certificateStatus: "PENDING",
        certificateIssuedAt: null,
        certificatePdfPath: null,
        certificateDispatchStatus: "NOT_DISPATCHED",
        certificateDispatchedAt: null,
        dispatchOrderId: null,
        createdBy: input.requestedBy,
        updatedBy: null,
      } as any);
    }
    return this.tryIssue(row.id, input.actorId, { strict: false });
  }

  async issuePending(id: number, adminId: number) {
    const row = await this.repo.findById(id);
    if (!row)
      throw new ErrorException("NOT_FOUND", "Stream certification not found");
    if (row.certificateStatus !== "PENDING") {
      throw new ErrorException(
        "INVALID_STATE",
        "Stream certificate is not in Pending state",
      );
    }
    return this.tryIssue(id, adminId, { strict: true });
  }

  listForAdmin(query: ListQueryDto) {
    return this.repo.listForAdmin(query as any);
  }

  listForStudent(studentId: number, franchiseId?: string) {
    return this.repo.listForStudent(studentId, franchiseId);
  }

  listForFranchise(franchiseId: string) {
    return this.repo.listForFranchise(franchiseId);
  }

  listDispatchEligible(query: ListQueryDto) {
    return this.repo.listDispatchEligible(query as any);
  }

  async getPdfBytes(id: number, expectedFranchiseId?: string): Promise<Uint8Array> {
    const row = await this.repo.findById(id);
    if (!row)
      throw new ErrorException("NOT_FOUND", "Stream certification not found");
    if (expectedFranchiseId && row.franchiseId !== expectedFranchiseId) {
      throw new ErrorException("NOT_FOUND", "Stream certification not found");
    }
    if (!row.certificatePdfPath) {
      throw new ErrorException(
        "INVALID_STATE",
        "Stream certificate has not been issued yet",
      );
    }
    const abs = path.isAbsolute(row.certificatePdfPath)
      ? row.certificatePdfPath
      : path.join(resolveProjectRoot(), "uploads", row.certificatePdfPath);
    try {
      return fs.readFileSync(abs);
    } catch {
      throw new ErrorException("INTERNAL", "Stream certificate PDF missing on disk");
    }
  }

  private async tryIssue(id: number, actorId: number, opts: { strict: boolean }) {
    const row = await this.repo.findById(id);
    if (!row)
      throw new ErrorException("NOT_FOUND", "Stream certification not found");

    const template = await this.certTemplates.findActiveByStream(row.streamId);
    if (!template) {
      if (opts.strict) {
        throw new ErrorException(
          "NOT_FOUND",
          "Stream certificate template not found",
        );
      }
      this.log.warn(
        `No template for stream ${row.streamId}; stream certification ${row.id} stays PENDING`,
      );
      return row;
    }

    const student = await this.studentsFacade.findById(row.studentId);
    if (!student)
      throw new ErrorException("NOT_FOUND", "Student not found");
    const stream = await this.streams.findById(row.streamId);
    const franchise = await this.franchises.findById(row.franchiseId as any);
    const franchisee = await this.franchisees.findById(row.createdBy);
    const franchiseeRaw = franchisee?.get({ plain: true }) as
      | { franchiseeSignature?: string | null }
      | undefined;
    const franchiseRaw = franchise?.get({ plain: true }) as
      | { name?: string }
      | undefined;

    const streamName = stream?.name ?? "";
    const fields: Record<string, string> = {
      student_name: student.name ?? "",
      student_stream: streamName,
      student_program: streamName,
      franchise_name: franchiseRaw?.name ?? row.franchiseId,
      year: String(new Date().getFullYear()),
    };

    const pdfBytes = await this.pdfRenderer.render({
      templatePdfPath: template.templatePdfPath,
      fieldCoordinates: template.fieldCoordinates as Record<string, any>,
      fields,
      franchiseeSignaturePath: franchiseeRaw?.franchiseeSignature ?? null,
    });
    if (!pdfBytes) {
      if (opts.strict) {
        throw new ErrorException("INTERNAL", "PDF generation failed");
      }
      this.log.warn(
        `Stream certificate PDF render failed; certification ${row.id} stays PENDING`,
      );
      return row;
    }

    const pdfRelPath = `certificates/stream-cert-${row.id}.pdf`;
    const absPath = path.join(resolveProjectRoot(), "uploads", pdfRelPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, pdfBytes);

    await this.repo.setIssued(row.id, pdfRelPath, actorId);

    const issueDate = new Date().toISOString().slice(0, 10);
    const event = new StreamCertificateIssuedEvent(
      row.id,
      row.studentId,
      student.name ?? "",
      (student as any).email ?? null,
      row.franchiseId,
      row.createdBy,
      row.programId,
      row.streamId,
      streamName,
      issueDate,
      Buffer.from(pdfBytes),
    );
    try {
      await this.events.publish(
        DomainEvent.CERTIFICATION_STREAM_CERTIFICATE_ISSUED,
        event,
      );
    } catch (e) {
      this.log.warn(
        `stream-certificate-issued event failed for certification ${row.id}: ${e}`,
      );
    }

    return this.repo.findById(row.id);
  }
}
