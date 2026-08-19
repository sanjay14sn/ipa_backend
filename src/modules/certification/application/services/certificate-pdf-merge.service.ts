import { Injectable, Logger } from "@nestjs/common";
import * as path from "path";
import * as fs from "fs";
import { PDFDocument } from "pdf-lib";
import { ErrorException } from "@shared/errors/error-exception";
import { resolveProjectRoot } from "@infra/paths/project-root";
import { StudentLevelCertificateRepository } from "@students/infrastructure/repositories/student-level-certificate.repository";
import { StudentLevelProgressionService } from "@students/application/services/student-level-progression.service";

/**
 * Merges certificate PDFs (one per `student_level_certificates` row) into a
 * single document suitable for downloading and physically printing as a batch.
 *
 * Each certificate is re-rendered live through the same path as the
 * single-certificate download (`buildCertificatePdfBuffer`), so bulk output
 * always matches what the single view shows — current template, current
 * student data, Roman-numeral levels. The PDF written to `uploads/` at issue
 * time is a point-in-time snapshot and only serves as a fallback when the
 * live render fails (e.g. the template has since been deleted), keeping old
 * batches printable.
 *
 * Lives in the certification module (not students) to keep merge concerns next
 * to the issuance/dispatch services; the child repo and progression service
 * are consumed via `StudentsModule`, which exports them.
 */
@Injectable()
export class CertificatePdfMergeService {
  private readonly log = new Logger(CertificatePdfMergeService.name);

  constructor(
    private readonly certs: StudentLevelCertificateRepository,
    private readonly progression: StudentLevelProgressionService,
  ) {}

  async mergeIssuedCertificates(certIds: number[]): Promise<Uint8Array> {
    if (!certIds.length) {
      throw new ErrorException("BAD_REQUEST", "No certificates to merge");
    }

    const rows = await this.certs.findByIdsForDispatch(certIds);
    const byId = new Map(rows.map((r) => [r.id, r]));

    const merged = await PDFDocument.create();
    const uploadsRoot = path.join(resolveProjectRoot(), "uploads");
    let pagesAdded = 0;

    for (const id of certIds) {
      const row = byId.get(id);
      if (!row) continue;
      const bytes = await this.loadCertificateBytes(
        id,
        row.certificatePdfPath,
        uploadsRoot,
      );
      if (!bytes) continue;
      try {
        const src = await PDFDocument.load(bytes);
        const copied = await merged.copyPages(src, src.getPageIndices());
        for (const p of copied) {
          merged.addPage(p);
          pagesAdded += 1;
        }
      } catch (e) {
        this.log.warn(`Failed to copy pages from certificate ${id}: ${e}`);
        continue;
      }
    }

    if (pagesAdded === 0) {
      throw new ErrorException(
        "INTERNAL",
        "Failed to merge any certificate PDFs (no readable source files)",
      );
    }
    return merged.save();
  }

  /** Live render first; stored issue-time snapshot only as fallback. */
  private async loadCertificateBytes(
    certId: number,
    relPath: string | null,
    uploadsRoot: string,
  ): Promise<Uint8Array | null> {
    try {
      return await this.progression.buildCertificatePdfBuffer(certId);
    } catch (e) {
      this.log.warn(
        `Live render failed for certificate ${certId}; falling back to stored PDF: ${e}`,
      );
    }
    if (!relPath) {
      this.log.warn(`certificate ${certId} has no certificatePdfPath; skipping`);
      return null;
    }
    const abs = path.isAbsolute(relPath)
      ? relPath
      : path.join(uploadsRoot, relPath);
    try {
      return fs.readFileSync(abs);
    } catch (e) {
      this.log.warn(
        `Cannot read certificate PDF for certificate ${certId} at ${abs}: ${e}`,
      );
      return null;
    }
  }
}
