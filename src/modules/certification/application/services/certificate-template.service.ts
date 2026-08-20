import { BadRequestException, Injectable } from "@nestjs/common";
import { DatabaseError, ForeignKeyConstraintError } from "@sequelize/core";
import * as fs from "fs";
import * as path from "path";
import { ErrorException } from "@shared/errors/error-exception";
import { CertificateTemplateRepository } from "../../infrastructure/repositories/certificate-template.repository";
import { CertificateTemplateLevelRepository } from "../../infrastructure/repositories/certificate-template-level.repository";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { SetCertificateTemplateDto } from "../dto/set-certificate-template.dto";
import { resolveProjectRoot } from "@infra/paths/project-root";

/** Shape of file from Nest `FileInterceptor` (multer memory storage). */
export type CertificateTemplateUploadFile = {
  mimetype: string;
  buffer: Buffer;
};

const DEFAULT_FIELD_COORDINATES = {
  student_name: { rect: [255, 338, 598, 354], label: "Student Name" },
  student_level: { rect: [184, 299, 359, 315], label: "Student Level" },
  student_program: { rect: [383, 298, 596, 314], label: "Student Program" },
  franchise_name: { rect: [177, 223, 635, 239], label: "Franchise Name" },
  year: { rect: [76, 100, 147, 116], label: "Year" },
  franchisee: { rect: [431, 98, 539, 114], label: "Franchisee" },
};

/**
 * Manages a program's POOL of named certificate templates. Every upload/create
 * INSERTs a new template (many per program) — there is no longer a single
 * "active" template per program/stream. Templates are attached to levels via
 * {@link CertificateLevelService}.
 */
@Injectable()
export class CertificateTemplateService {
  constructor(
    private readonly templates: CertificateTemplateRepository,
    private readonly levelTemplates: CertificateTemplateLevelRepository,
  ) {}

  listTemplates(query: ListQueryDto = {}) {
    return this.templates.list(query);
  }

  /** Full pool for a program (named templates, many per program). */
  listForProgram(programId: number) {
    return this.templates.findByProgram(programId);
  }

  getById(id: number) {
    return this.templates.findById(id);
  }

  createTemplate(adminId: number, dto: SetCertificateTemplateDto) {
    return this.templates.create({
      programId: dto.programId,
      name: dto.name,
      templatePdfPath: dto.templatePdfPath,
      certificateTitle: dto.certificateTitle,
      issuerName: dto.issuerName,
      fieldCoordinates: dto.fieldCoordinates,
      additionalText: dto.additionalText ?? null,
      isActive: dto.isActive ?? true,
      createdBy: adminId,
    } as any);
  }

  async uploadAndSaveTemplate(
    programId: number,
    adminId: number,
    file: CertificateTemplateUploadFile,
    data: {
      name?: string;
      certificateTitle?: string;
      issuerName?: string;
      fieldCoordinates?: Record<string, unknown>;
      additionalText?: string;
      isActive?: boolean;
    },
  ) {
    if (file.mimetype !== "application/pdf") {
      throw new BadRequestException("Only PDF files are allowed");
    }
    const name = data.name?.trim();
    if (!name) {
      throw new BadRequestException("Certificate name is required");
    }

    const dir = path.join(
      resolveProjectRoot(),
      "uploads",
      "certificate-templates",
    );
    fs.mkdirSync(dir, { recursive: true });
    const filename = `template-${programId}-${Date.now()}.pdf`;
    const fullPath = path.join(dir, filename);
    fs.writeFileSync(fullPath, file.buffer);
    const templatePdfPath = `certificate-templates/${filename}`;

    try {
      // Always a new pool template — no replace of an "active" one.
      return await this.templates.create({
        programId,
        name,
        templatePdfPath,
        certificateTitle: data.certificateTitle || "Certificate of Completion",
        issuerName: data.issuerName || "Ideal Play Abacus",
        fieldCoordinates: data.fieldCoordinates ?? DEFAULT_FIELD_COORDINATES,
        additionalText: data.additionalText ?? null,
        isActive: data.isActive ?? true,
        createdBy: adminId,
      } as any);
    } catch (err) {
      // Revert the saved file if the DB write fails.
      try {
        fs.unlinkSync(fullPath);
      } catch {
        /* ignore */
      }
      throw err;
    }
  }

  /**
   * Replace the PDF of an EXISTING pool template in place — same id, level
   * attachments untouched. Safe because issued certificates are rendered at
   * approval time and stored per student; a file swap only affects renders
   * from now on (pending approvals included). Coordinates ride along in the
   * same call so fields can be re-placed against the new layout.
   */
  async replaceTemplateFile(
    id: number,
    adminId: number,
    file: CertificateTemplateUploadFile,
    data: {
      name?: string;
      certificateTitle?: string;
      issuerName?: string;
      fieldCoordinates?: Record<string, unknown>;
      additionalText?: string;
      isActive?: boolean;
    },
  ) {
    if (!file || file.mimetype !== "application/pdf") {
      throw new BadRequestException("Only PDF files are allowed");
    }
    const existing = await this.templates.findById(id);
    if (!existing) {
      throw new ErrorException("NOT_FOUND", "Certificate template not found");
    }

    const dir = path.join(
      resolveProjectRoot(),
      "uploads",
      "certificate-templates",
    );
    fs.mkdirSync(dir, { recursive: true });
    const filename = `template-${existing.programId}-${Date.now()}.pdf`;
    const fullPath = path.join(dir, filename);
    fs.writeFileSync(fullPath, file.buffer);
    const templatePdfPath = `certificate-templates/${filename}`;

    const patch: Record<string, unknown> = { templatePdfPath, updatedBy: adminId };
    if (data.name?.trim()) patch.name = data.name.trim();
    if (data.certificateTitle !== undefined)
      patch.certificateTitle = data.certificateTitle;
    if (data.issuerName !== undefined) patch.issuerName = data.issuerName;
    if (data.fieldCoordinates !== undefined)
      patch.fieldCoordinates = data.fieldCoordinates;
    if (data.additionalText !== undefined)
      patch.additionalText = data.additionalText;
    if (data.isActive !== undefined) patch.isActive = data.isActive;

    try {
      await this.templates.update({ id } as any, patch as any);
    } catch (err) {
      // Revert the saved file if the DB write fails.
      try {
        fs.unlinkSync(fullPath);
      } catch {
        /* ignore */
      }
      throw err;
    }

    // Nothing references the old source file after the swap (issued certs
    // keep their own rendered PDFs) — best-effort cleanup.
    const oldPath = existing.templatePdfPath;
    if (oldPath && oldPath !== templatePdfPath) {
      try {
        fs.unlinkSync(path.join(resolveProjectRoot(), "uploads", oldPath));
      } catch {
        /* ignore */
      }
    }
    return this.templates.findById(id);
  }

  async updateTemplate(
    id: number,
    adminId: number,
    dto: Partial<SetCertificateTemplateDto>,
  ) {
    const patch: Record<string, unknown> = { updatedBy: adminId };
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.templatePdfPath !== undefined)
      patch.templatePdfPath = dto.templatePdfPath;
    if (dto.certificateTitle !== undefined)
      patch.certificateTitle = dto.certificateTitle;
    if (dto.issuerName !== undefined) patch.issuerName = dto.issuerName;
    if (dto.fieldCoordinates !== undefined)
      patch.fieldCoordinates = dto.fieldCoordinates;
    if (dto.additionalText !== undefined)
      patch.additionalText = dto.additionalText;
    if (dto.isActive !== undefined) patch.isActive = dto.isActive;
    await this.templates.update({ id } as any, patch as any);
    return this.templates.findById(id);
  }

  /**
   * Remove a template from the pool. Detaches it from every level first (also
   * enforced by the join-table FK cascade). If the template has already been
   * issued to students, the `student_level_certificates` FK is RESTRICT, so the
   * delete is blocked and we surface a friendly error — issued history is never
   * silently wiped.
   */
  async deleteTemplate(id: number): Promise<void> {
    await this.levelTemplates.deleteByTemplateId(id);
    try {
      await this.templates.destroy({ id } as any);
    } catch (err) {
      if (isBlockedByIssuedCertificates(err)) {
        throw new ErrorException(
          "BAD_REQUEST",
          "This certificate has already been issued to students and cannot be deleted. " +
            "It has been removed from all levels — attach a replacement template " +
            "to those levels instead, and mark this one inactive.",
        );
      }
      throw err;
    }
  }
}

/**
 * PostgreSQL < 18 reports a blocked ON DELETE RESTRICT as SQLSTATE 23503,
 * which Sequelize maps to ForeignKeyConstraintError. PostgreSQL 18+ raises
 * 23001 (restrict_violation) instead, which falls through Sequelize's mapping
 * as a generic DatabaseError with the driver error on `cause` — so both
 * shapes must be detected. The only RESTRICT FK referencing
 * certificate_template is student_level_certificates.
 */
function isBlockedByIssuedCertificates(err: unknown): boolean {
  if (err instanceof ForeignKeyConstraintError) return true;
  return (
    err instanceof DatabaseError &&
    (err.cause as { code?: string } | undefined)?.code === "23001"
  );
}
