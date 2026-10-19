import { Injectable } from "@nestjs/common";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import {
  ProfilePhotoStorageService,
  type UploadedPhoto,
} from "@infra/uploads/profile-photo-storage.service";
import { StudentRepository } from "../../infrastructure/repositories/student.repository";
import { StudentEnrollmentService } from "./student-enrollment.service";
import { StudentNotFoundError } from "../../students.errors";

/**
 * Profile-photo replace/remove for students. Scoping is delegated to the
 * enrollment service's single-record reads (franchise equality for the
 * franchisee realm, staff-admin narrowing for admins) so the photo routes
 * can never see a student their caller couldn't.
 */
@Injectable()
export class StudentPhotoService {
  constructor(
    private readonly enrollment: StudentEnrollmentService,
    private readonly repo: StudentRepository,
    private readonly photoStorage: ProfilePhotoStorageService,
  ) {}

  async replaceForFranchise(
    id: number,
    franchiseId: string,
    file: UploadedPhoto,
    updatedBy: number,
  ): Promise<{ photoPath: string | null }> {
    const student = await this.enrollment.findByIdForFranchise(id, franchiseId);
    return this.replace(id, student.photoPath ?? null, file, updatedBy);
  }

  async removeForFranchise(
    id: number,
    franchiseId: string,
    updatedBy: number,
  ): Promise<{ photoPath: string | null }> {
    const student = await this.enrollment.findByIdForFranchise(id, franchiseId);
    return this.remove(id, student.photoPath ?? null, updatedBy);
  }

  async replaceForSelf(
    studentId: number,
    file: UploadedPhoto,
  ): Promise<{ photoPath: string | null }> {
    const student = await this.repo.findById(studentId);
    if (!student) throw new StudentNotFoundError();
    return this.replace(studentId, student.photoPath ?? null, file, studentId);
  }

  async removeForSelf(
    studentId: number,
  ): Promise<{ photoPath: string | null }> {
    const student = await this.repo.findById(studentId);
    if (!student) throw new StudentNotFoundError();
    return this.remove(studentId, student.photoPath ?? null, studentId);
  }

  async replaceForAdmin(
    id: number,
    file: UploadedPhoto,
    admin: AdminJwtPayload,
  ): Promise<{ photoPath: string | null }> {
    const student = await this.enrollment.findById(id, admin);
    return this.replace(id, student.photoPath ?? null, file, admin.sub);
  }

  async removeForAdmin(
    id: number,
    admin: AdminJwtPayload,
  ): Promise<{ photoPath: string | null }> {
    const student = await this.enrollment.findById(id, admin);
    return this.remove(id, student.photoPath ?? null, admin.sub);
  }

  private async replace(
    id: number,
    oldPath: string | null,
    file: UploadedPhoto,
    updatedBy: number,
  ): Promise<{ photoPath: string | null }> {
    const saved = this.photoStorage.savePhoto(file, "students", id);
    try {
      await this.repo.updatePhotoPath(id, saved.relativePath, updatedBy);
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
    await this.repo.updatePhotoPath(id, null, updatedBy);
    this.photoStorage.deletePhoto(oldPath);
    return { photoPath: null };
  }
}
