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
   * certification id) into one document. A stream certificate is placed
   * immediately AFTER its student's level certificate (stream completion is
   * coupled to the last level, so each student's pair prints back-to-back);
   * stream certs whose student has no level cert in the batch go at the end.
   */
  async mergeForDispatch(
    progressionIds: number[],
    streamCertificationIds: number[],
  ): Promise<Uint8Array> {
    if (!progressionIds.length && !streamCertificationIds.length) {
      throw new ErrorException("BAD_REQUEST", "No certificates to merge");
    }

    const entries: Array<{ label: string; relPath: string | null }> = [];

    // Stream cert rows queued per student, in caller order.
    const streamByStudent = new Map<
      number,
      Array<{ id: number; certificatePdfPath: string | null }>
    >();
    if (streamCertificationIds.length) {
      const rows = await this.streamCertifications.findDispatchEligibleByIds(
        streamCertificationIds,
      );
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const id of streamCertificationIds) {
        const row = byId.get(id);
        if (!row) continue;
        const studentId = (row as any).studentId as number;
        if (!streamByStudent.has(studentId)) streamByStudent.set(studentId, []);
        streamByStudent.get(studentId)!.push({
          id: row.id,
          certificatePdfPath: row.certificatePdfPath,
        });
      }
    }

    const pushStreamEntries = (studentId: number) => {
      const queued = streamByStudent.get(studentId);
      if (!queued) return;
      streamByStudent.delete(studentId);
      for (const cert of queued) {
        entries.push({
          label: `stream certification ${cert.id}`,
          relPath: cert.certificatePdfPath,
        });
      }
    };

    if (progressionIds.length) {
      const rows = await this.progressions.findByIdsForDispatch(progressionIds);
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const id of progressionIds) {
        const row = byId.get(id);
        if (!row) continue;
        entries.push({
          label: `progression ${row.id}`,
          relPath: row.certificatePdfPath,
        });
        pushStreamEntries((row as any).studentId as number);
      }
    }

    // Stream certs with no level cert in this batch (e.g. issued after the
    // level cert had already been dispatched).
    for (const studentId of [...streamByStudent.keys()]) {
      pushStreamEntries(studentId);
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
