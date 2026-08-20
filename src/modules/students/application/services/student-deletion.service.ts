import { Injectable } from "@nestjs/common";
import { isRestrictViolation } from "@shared/errors/restrict-violation";
import { TransactionService } from "@infra/database/transaction.service";
import { ProfilePhotoStorageService } from "@infra/uploads/profile-photo-storage.service";
import {
  StudentDeletionReferencedError,
  StudentNotFoundError,
} from "../../students.errors";
import { StudentRepository } from "../../infrastructure/repositories/student.repository";
import { StudentLevelProgressionRepository } from "../../infrastructure/repositories/student-level-progression.repository";
import { StudentLevelCertificateRepository } from "../../infrastructure/repositories/student-level-certificate.repository";

/**
 * Super-admin hard delete of a student (route-gated by SuperAdminGuard).
 *
 * Irreversible by design: the student row goes along with their progression
 * and certificate history. Order lines keep their financial history — the DB
 * nulls `order_items.studentId` (SET NULL FK) and dispatch rows carry their
 * own denormalized student snapshot, so past orders stay intact and readable.
 */
@Injectable()
export class StudentDeletionService {
  constructor(
    private readonly students: StudentRepository,
    private readonly progressions: StudentLevelProgressionRepository,
    private readonly certificates: StudentLevelCertificateRepository,
    private readonly transactions: TransactionService,
    private readonly photoStorage: ProfilePhotoStorageService,
  ) {}

  async deleteStudent(id: number): Promise<{ message: string }> {
    const student = await this.students.findById(id);
    if (!student) throw new StudentNotFoundError();
    const photoPath = student.photoPath ?? null;

    try {
      await this.transactions.run(async (t) => {
        // Children deleted explicitly (certs before progressions before the
        // root) so the outcome never depends on FK cascade behaviour —
        // sync-built and migration-built databases drifted on these FKs.
        await this.certificates.deleteAllForStudent(id, t);
        await this.progressions.deleteAllForStudent(id, t);
        await this.students.destroy({ id } as any, { transaction: t });
      });
    } catch (err) {
      if (isRestrictViolation(err)) {
        throw new StudentDeletionReferencedError();
      }
      throw err;
    }

    // Post-commit, best-effort: deletePhoto never throws, it logs orphans.
    this.photoStorage.deletePhoto(photoPath);
    return { message: "Student deleted" };
  }
}
