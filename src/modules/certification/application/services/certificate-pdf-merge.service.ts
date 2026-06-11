import { Injectable, Logger } from "@nestjs/common";
import * as path from "path";
import * as fs from "fs";
import { PDFDocument } from "pdf-lib";
import { ErrorException } from "@shared/errors/error-exception";
import { resolveProjectRoot } from "@infra/paths/project-root";
import { StudentLevelProgressionRepository } from "@students/infrastructure/repositories/student-level-progression.repository";
import { StudentStreamCertificationRepository } from "../../infrastructure/repositories/student-stream-certification.repository";

/**
 * Merges previously-issued per-student certificate PDFs into a single document,
 * one cert per page, suitable for downloading and physically printing as a
 * single batch. Pulls each row's `certificatePdfPath` from `uploads/` on disk.
 *
 * Lives in the certification module (not students) to keep merge concerns next
 * to the issuance/dispatch services and avoid circular module imports —
 * `OrderManagementModule` already imports `StudentsModule`.
 */
@Injectable()
export class CertificatePdfMergeService {
  private readonly log = new Logger(CertificatePdfMergeService.name);

  constructor(
    private readonly progressions: StudentLevelProgressionRepository,
    private readonly streamCertifications: StudentStreamCertificationRepository,
  ) {}

  async mergeIssuedCertificates(progressionIds: number[]): Promise<Uint8Array> {
    return this.mergeForDispatch(progressionIds, []);
  }

  /**
   * Merge level-cert PDFs (by progression id) and stream-cert PDFs (by stream
   * certification id) into one document — level certs first, then stream
   * certs, each preserving caller order.
   */
  async mergeForDispatch(
    progressionIds: number[],
    streamCertificationIds: number[],
  ): Promise<Uint8Array> {
    if (!progressionIds.length && !streamCertificationIds.length) {
      throw new ErrorException("BAD_REQUEST", "No certificates to merge");
    }

    const entries: Array<{ label: string; relPath: string | null }> = [];

    if (progressionIds.length) {
      const rows = await this.progressions.findByIdsForDispatch(progressionIds);
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const id of progressionIds) {
        const row = byId.get(id);
        if (row)
          entries.push({
            label: `progression ${row.id}`,
            relPath: row.certificatePdfPath,
          });
      }
    }

    if (streamCertificationIds.length) {
      const rows = await this.streamCertifications.findDispatchEligibleByIds(
        streamCertificationIds,
      );
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const id of streamCertificationIds) {
        const row = byId.get(id);
        if (row)
          entries.push({
            label: `stream certification ${row.id}`,
            relPath: row.certificatePdfPath,
          });
      }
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
