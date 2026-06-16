import { Injectable, Logger } from "@nestjs/common";
import * as path from "path";
import * as fs from "fs";
import { PDFDocument } from "pdf-lib";
import { ErrorException } from "@shared/errors/error-exception";
import { resolveProjectRoot } from "@infra/paths/project-root";
import { StudentLevelCertificateRepository } from "@students/infrastructure/repositories/student-level-certificate.repository";

/**
 * Merges previously-issued certificate PDFs (one per `student_level_certificates`
 * row) into a single document suitable for downloading and physically printing
 * as a batch. Pulls each row's `certificatePdfPath` from `uploads/` on disk and
 * copies all of its pages through.
 *
 * Lives in the certification module (not students) to keep merge concerns next
 * to the issuance/dispatch services; the child repo is consumed via
 * `StudentsModule`, which exports it.
 */
@Injectable()
export class CertificatePdfMergeService {
  private readonly log = new Logger(CertificatePdfMergeService.name);

  constructor(private readonly certs: StudentLevelCertificateRepository) {}

  async mergeIssuedCertificates(certIds: number[]): Promise<Uint8Array> {
    if (!certIds.length) {
      throw new ErrorException("BAD_REQUEST", "No certificates to merge");
    }

    const entries: Array<{ label: string; relPath: string | null }> = [];
    const rows = await this.certs.findByIdsForDispatch(certIds);
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const id of certIds) {
      const row = byId.get(id);
      if (row)
        entries.push({
          label: `certificate ${row.id}`,
          relPath: row.certificatePdfPath,
        });
    }

    const merged = await PDFDocument.create();
    const uploadsRoot = path.join(resolveProjectRoot(), "uploads");
    let pagesAdded = 0;

    for (const entry of entries) {
      if (!entry.relPath) {
        this.log.warn(`${entry.label} has no certificatePdfPath; skipping`);
        continue;
      }
      const abs = path.isAbsolute(entry.relPath)
        ? entry.relPath
        : path.join(uploadsRoot, entry.relPath);
      let bytes: Buffer;
      try {
        bytes = fs.readFileSync(abs);
      } catch (e) {
        this.log.warn(`Cannot read certificate PDF for ${entry.label} at ${abs}: ${e}`);
        continue;
      }
      try {
        const src = await PDFDocument.load(bytes);
        const copied = await merged.copyPages(src, src.getPageIndices());
        for (const p of copied) {
          merged.addPage(p);
          pagesAdded += 1;
        }
      } catch (e) {
        this.log.warn(`Failed to copy pages from ${entry.label}: ${e}`);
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
}
