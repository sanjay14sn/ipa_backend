import { Injectable, Logger } from "@nestjs/common";
import * as path from "path";
import * as fs from "fs";
import { PDFDocument } from "pdf-lib";
import { ErrorException } from "@shared/errors/error-exception";
import { resolveProjectRoot } from "@infra/paths/project-root";
import { StudentLevelProgressionRepository } from "@students/infrastructure/repositories/student-level-progression.repository";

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
  ) {}

  /**
   * Merge the certificate PDFs of the given progression IDs into a single
   * `Uint8Array` PDF. Order of input IDs is preserved in output pages.
   *
   * - If a row has no `certificatePdfPath`, it is skipped (warning logged).
   * - If the file is missing on disk, it is skipped (warning logged).
   * - If NO pages can be added, throws `INTERNAL` rather than returning an
   *   empty PDF, so the caller surfaces a clear error to the admin UI.
   */
  async mergeIssuedCertificates(progressionIds: number[]): Promise<Uint8Array> {
    if (!progressionIds.length) {
      throw new ErrorException("BAD_REQUEST", "No certificates to merge");
    }
    const rows = await this.progressions.findByIdsForDispatch(progressionIds);
    // Preserve caller order
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ordered = progressionIds
      .map((id) => byId.get(id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));

    const merged = await PDFDocument.create();
    const uploadsRoot = path.join(resolveProjectRoot(), "uploads");
    let pagesAdded = 0;

    for (const row of ordered) {
      const relPath = row.certificatePdfPath;
      if (!relPath) {
        this.log.warn(
          `Progression ${row.id} has no certificatePdfPath; skipping`,
        );
        continue;
      }
      const abs = path.isAbsolute(relPath)
        ? relPath
        : path.join(uploadsRoot, relPath);
      let bytes: Buffer;
      try {
        bytes = fs.readFileSync(abs);
      } catch (e) {
        this.log.warn(
          `Cannot read certificate PDF for progression ${row.id} at ${abs}: ${e}`,
        );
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
        this.log.warn(`Failed to copy pages from progression ${row.id}: ${e}`);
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
