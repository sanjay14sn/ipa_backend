import { BadRequestException, Injectable } from "@nestjs/common";
import * as fs from "fs";
import * as path from "path";
import { CertificateTemplateRepository } from "../../infrastructure/repositories/certificate-template.repository";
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

@Injectable()
export class CertificateTemplateService {
  constructor(private readonly templates: CertificateTemplateRepository) {}

  listTemplates(query: ListQueryDto = {}) {
    return this.templates.list(query);
  }

  createTemplate(adminId: number, dto: SetCertificateTemplateDto) {
    return this.templates.create({
      programId: dto.programId,
      streamId: dto.streamId ?? null,
      templatePdfPath: dto.templatePdfPath,
      certificateTitle: dto.certificateTitle,
      issuerName: dto.issuerName,
      fieldCoordinates: dto.fieldCoordinates,
      additionalText: dto.additionalText ?? null,
      isActive: true,
      createdBy: adminId,
    } as any);
  }

  async uploadAndSaveTemplate(
    programId: number,
    adminId: number,
    file: CertificateTemplateUploadFile,
    data: {
      certificateTitle?: string;
      issuerName?: string;
      fieldCoordinates?: Record<string, unknown>;
      additionalText?: string;
      isActive?: boolean;
    },
    streamId?: number | null,
  ) {
    if (file.mimetype !== "application/pdf") {
      throw new BadRequestException("Only PDF files are allowed");
    }
    const dir = path.join(
      resolveProjectRoot(),
      "uploads",
      "certificate-templates",
    );
    fs.mkdirSync(dir, { recursive: true });
    const filename = streamId
      ? `template-stream-${streamId}-${Date.now()}.pdf`
      : `template-${programId}-${Date.now()}.pdf`;
    const fullPath = path.join(dir, filename);
    fs.writeFileSync(fullPath, file.buffer);
    const templatePdfPath = `certificate-templates/${filename}`;

    try {
      const existing = streamId
        ? await this.templates.findActiveByStream(streamId)
        : await this.templates.findActiveByProgram(programId);
      if (existing) {
        await this.templates.update(
          { id: existing.id } as any,
          {
            templatePdfPath,
            certificateTitle:
              data.certificateTitle ?? existing.certificateTitle,
            issuerName: data.issuerName ?? existing.issuerName,
            fieldCoordinates:
              data.fieldCoordinates ?? DEFAULT_FIELD_COORDINATES,
            additionalText: data.additionalText ?? existing.additionalText,
            isActive: data.isActive ?? existing.isActive,
            updatedBy: adminId,
          } as any,
        );
        return this.templates.findById(existing.id);
      } else {
        return this.templates.create({
          programId,
          streamId: streamId ?? null,
          templatePdfPath,
          certificateTitle:
            data.certificateTitle ||
            (streamId
              ? "Stream Completion Certificate"
              : "Certificate of Completion"),
          issuerName: data.issuerName || "Ideal Play Abacus",
          fieldCoordinates: data.fieldCoordinates ?? DEFAULT_FIELD_COORDINATES,
          additionalText: data.additionalText ?? null,
          isActive: data.isActive ?? true,
          createdBy: adminId,
        } as any);
      }
    } catch (err) {
      // Revert the saved file if DB operation fails
      try {
        fs.unlinkSync(fullPath);
      } catch {
        /* ignore */
      }
      throw err;
    }
  }

  async updateTemplate(
    id: number,
    adminId: number,
    dto: Partial<SetCertificateTemplateDto>,
  ) {
    const patch: Record<string, unknown> = { updatedBy: adminId };
    if (dto.templatePdfPath !== undefined)
      patch.templatePdfPath = dto.templatePdfPath;
    if (dto.certificateTitle !== undefined)
      patch.certificateTitle = dto.certificateTitle;
    if (dto.issuerName !== undefined) patch.issuerName = dto.issuerName;
    if (dto.fieldCoordinates !== undefined)
      patch.fieldCoordinates = dto.fieldCoordinates;
    if (dto.additionalText !== undefined)
      patch.additionalText = dto.additionalText;
    await this.templates.update({ id } as any, patch as any);
    return this.templates.findById(id);
  }
}
