import { Injectable } from "@nestjs/common";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import {
  ProfilePhotoStorageService,
  type UploadedPhoto,
} from "@infra/uploads/profile-photo-storage.service";
import { CourseInstructorRepository } from "../../infrastructure/repositories/course-instructor.repository";
import { CIService } from "./ci.service";

/**
 * Profile-photo replace/remove for course instructors. Scoping is delegated
 * to CIService's single-record reads (handler-or-attached-franchise for the
 * franchisee realm, staff-admin narrowing for admins).
 */
@Injectable()
export class CIPhotoService {
  constructor(
    private readonly ci: CIService,
    private readonly ciRepo: CourseInstructorRepository,
    private readonly photoStorage: ProfilePhotoStorageService,
  ) {}

  async replaceForFranchise(
    id: number,
    franchiseId: string,
    file: UploadedPhoto,
    updatedBy: number,
  ): Promise<{ photoPath: string | null }> {
    const ci = await this.ci.getForFranchise(id, franchiseId);
    return this.replace(id, ci.photoPath ?? null, file, updatedBy);
  }

  async removeForFranchise(
    id: number,
    franchiseId: string,
    updatedBy: number,
  ): Promise<{ photoPath: string | null }> {
    const ci = await this.ci.getForFranchise(id, franchiseId);
    return this.remove(id, ci.photoPath ?? null, updatedBy);
  }

  async replaceForAdmin(
    id: number,
    file: UploadedPhoto,
    admin: AdminJwtPayload,
  ): Promise<{ photoPath: string | null }> {
    const ci = await this.ci.getForAdmin(id, admin);
    return this.replace(id, ci.photoPath ?? null, file, admin.sub);
  }

  async removeForAdmin(
    id: number,
    admin: AdminJwtPayload,
  ): Promise<{ photoPath: string | null }> {
    const ci = await this.ci.getForAdmin(id, admin);
    return this.remove(id, ci.photoPath ?? null, admin.sub);
  }

  private async replace(
    id: number,
    oldPath: string | null,
    file: UploadedPhoto,
    updatedBy: number,
  ): Promise<{ photoPath: string | null }> {
    const saved = this.photoStorage.savePhoto(file, "course-instructors", id);
    try {
      await this.ciRepo.updatePhotoPath(id, saved.relativePath, updatedBy);
    } catch (err) {
      // A failed DB write must not leave an unreferenced blob behind.
      this.photoStorage.deletePhoto(saved.relativePath);
      throw err;
    }
    // Old bytes go only after the row points at the new file.
    this.photoStorage.deletePhoto(oldPath);
    return { photoPath: saved.relativePath };
  }

  private async remove(
    id: number,
    oldPath: string | null,
    updatedBy: number,
  ): Promise<{ photoPath: string | null }> {
    await this.ciRepo.updatePhotoPath(id, null, updatedBy);
    this.photoStorage.deletePhoto(oldPath);
    return { photoPath: null };
  }
}
