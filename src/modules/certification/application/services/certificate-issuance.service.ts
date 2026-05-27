import { Injectable } from "@nestjs/common";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { StudentLevelProgressionService } from "@students/application/services/student-level-progression.service";
import { CITrainingReadFacade } from "@ci-training/application/services/ci-training-read.facade";
import {
  CertificateIneligibleInstructorError,
  CertificateStudentMismatchError,
} from "../../certification.errors";
import { BulkCertificateRequestDto } from "../dto/bulk-certificate-request.dto";
import { StudentsReadFacade } from "@students/application/facades/students-read.facade";

@Injectable()
export class CertificateIssuanceService {
  constructor(
    private readonly progression: StudentLevelProgressionService,
    private readonly students: StudentsReadFacade,
    private readonly ciTrainingReads: CITrainingReadFacade,
  ) {}

  listForFranchise(franchiseId: string, query: ListQueryDto = {}) {
    return this.progression.listCertificatesForFranchise(franchiseId, query);
  }

  listForStudentInFranchise(
    studentId: number,
    franchiseId: string,
    query: ListQueryDto = {},
  ) {
    return this.progression.listCertificatesForStudent(
      studentId,
      franchiseId,
      query,
    );
  }

  listForStudentAdmin(studentId: number, query: ListQueryDto = {}) {
    return this.progression.listCertificatesForStudentAdmin(studentId, query);
  }

  listForAdmin(query: ListQueryDto = {}) {
    return this.progression.listCertificatesForAdmin(query);
  }

  listSummariesForAdmin(query: ListQueryDto = {}) {
    return this.progression.listCertificateSummariesForAdmin(query);
  }

  async bulkRequestCertificate(
    franchiseeId: number,
    franchiseId: string,
    dto: BulkCertificateRequestDto,
  ) {
    const eligible = await this.ciTrainingReads.listEligibleForCertificate(
      franchiseId,
      [dto.levelId],
      dto.programId,
    );
    if (!eligible.some((ci) => ci.id === dto.courseInstructorId)) {
      throw new CertificateIneligibleInstructorError();
    }

    const studentViews = await Promise.all(
      dto.students.map((entry) =>
        this.students.findByIdForFranchise(entry.studentId, franchiseId),
      ),
    );
    const mismatch = studentViews.some(
      (v) => !v || v.programId !== dto.programId || v.levelId !== dto.levelId,
    );
    if (mismatch) throw new CertificateStudentMismatchError();

    return this.progression.bulkRequestCertificate(
      franchiseeId,
      franchiseId,
      dto,
    );
  }

  approveCertificate(id: number, adminId: number, targetOrderId?: number) {
    return this.progression.approveCertificate(id, adminId, targetOrderId);
  }

  /**
   * Bulk-approve PENDING certificates. RENAMED from `bulkDispatchCertificates`,
   * which was a misnomer — this method only ISSUES certificates (generates the
   * PDF + emits `CERTIFICATION_CERTIFICATE_ISSUED`). True bulk DISPATCH (mark
   * physically sent + attach to a dispatch order) now lives in
   * `CertificateDispatchService.previewMergedPdf` and `confirmDispatch`.
   * The `orderId` parameter that previously coupled approve-with-target-order
   * has been dropped — approval no longer targets an order.
   */
  async bulkApproveCertificates(
    ids: number[],
    adminId: number,
  ): Promise<{ succeeded: number[]; failed: number[] }> {
    const succeeded: number[] = [];
    const failed: number[] = [];
    for (const id of ids) {
      try {
        await this.approveCertificate(id, adminId);
        succeeded.push(id);
      } catch {
        failed.push(id);
      }
    }
    return { succeeded, failed };
  }

  buildCertificatePdfBuffer(id: number, expectedFranchiseId?: string) {
    return this.progression.buildCertificatePdfBuffer(id, expectedFranchiseId);
  }

  rejectCertificate(id: number, reason: string, adminId: number) {
    return this.progression.rejectCertificate(id, reason, adminId);
  }
}
