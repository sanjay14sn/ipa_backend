import { Injectable } from "@nestjs/common";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { StudentLevelProgressionService } from "@students/application/services/student-level-progression.service";
import { CITrainingReadFacade } from "@ci-training/application/services/ci-training-read.facade";
import {
  CertificateIneligibleInstructorError,
  CertificateStudentMismatchError,
  CertificateCompletionDateError,
} from "../../certification.errors";
import { BulkCertificateRequestDto } from "../dto/bulk-certificate-request.dto";
import { StudentsReadFacade } from "@students/application/facades/students-read.facade";
import { TransactionService } from "@infra/database/transaction.service";

@Injectable()
export class CertificateIssuanceService {
  constructor(
    private readonly progression: StudentLevelProgressionService,
    private readonly students: StudentsReadFacade,
    private readonly ciTrainingReads: CITrainingReadFacade,
    private readonly tx: TransactionService,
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
    // 1. Per-group CI eligibility check
    for (const group of dto.groups) {
      const eligible = await this.ciTrainingReads.listEligibleForCertificate(
        franchiseId,
        [group.levelId],
        group.programId,
      );
      if (!eligible.some((ci) => ci.id === group.courseInstructorId)) {
        throw new CertificateIneligibleInstructorError();
      }
    }

    // 2. Batch-fetch all students in one query
    const allStudentIds = [
      ...new Set(dto.groups.flatMap((g) => g.students.map((s) => s.studentId))),
    ];
    const studentViews = await this.students.findManyByIdForFranchise(
      allStudentIds,
      franchiseId,
    );
    const studentMap = new Map(studentViews.map((v) => [v.id, v]));

    // 3. Per-group student validation
    for (const group of dto.groups) {
      for (const s of group.students) {
        const view = studentMap.get(s.studentId);
        if (!view || view.programId !== group.programId || view.levelId !== group.levelId) {
          throw new CertificateStudentMismatchError();
        }
      }
    }

    // 3b. Validate completion dates against each student's course-duration window
    const allCompletionDates = dto.groups.flatMap((g) =>
      g.students.map((s) => ({ studentId: s.studentId, completionDate: s.completionDate }))
    );
    const allStudentIdsForWindow = [...new Set(allCompletionDates.map((e) => e.studentId))];
    const windows = await this.students.getCertificateCompletionWindows(
      allStudentIdsForWindow,
      franchiseId,
    );
    const now = new Date();
    for (const { studentId, completionDate } of allCompletionDates) {
      const minDate = windows.get(studentId);
      const cd = new Date(completionDate);
      if (cd > now) throw new CertificateCompletionDateError();
      if (minDate && cd < minDate) throw new CertificateCompletionDateError();
    }

    // 4. Persist all groups in a single transaction
    return this.tx.run(async (transaction) =>
      this.progression.bulkRequestCertificate(franchiseeId, franchiseId, dto, {
        transaction,
      }),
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
