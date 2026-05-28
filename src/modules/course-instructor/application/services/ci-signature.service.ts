import { Injectable } from "@nestjs/common";
import * as fs from "fs";
import * as path from "path";
import { resolveProjectRoot } from "@infra/paths/project-root";
import { CourseInstructorRepository } from "../../infrastructure/repositories/course-instructor.repository";
import { ErrorException } from "@shared/errors/error-exception";

@Injectable()
export class CISignatureService {
  constructor(private readonly ciRepo: CourseInstructorRepository) {}

  /**
   * Returns the signature path to stamp on the agreement.
   *
   * - If the instructor has a stored signature and the file exists on disk,
   *   and no new upload was provided: return the stored path (confirmation-only flow).
   * - If a new upload path is provided: persist it on the instructor row first,
   *   then return it (first-time or replacement flow).
   * - If no upload and nothing fetchable: throw SIGNATURE_REQUIRED so the caller
   *   can instruct the client to prompt for an upload.
   */
  async resolveOrCaptureSignature(
    instructorId: number,
    uploadedPath?: string,
  ): Promise<string> {
    const row = await this.ciRepo.findById(instructorId);
    const stored = row?.ciSignature ?? null;
    const uploadsRoot = path.join(resolveProjectRoot(), "uploads");
    const isFetchable =
      stored != null && fs.existsSync(path.join(uploadsRoot, stored));

    if (uploadedPath) {
      await this.ciRepo.updateSignature(instructorId, uploadedPath);
      return uploadedPath;
    }

    if (isFetchable) {
      return stored!;
    }

    throw new ErrorException(
      "SIGNATURE_REQUIRED",
      "CI signature is missing; please upload your signature.",
    );
  }

  async replaceSignature(
    instructorId: number,
    uploadedPath: string,
  ): Promise<void> {
    await this.ciRepo.updateSignature(instructorId, uploadedPath);
  }
}
