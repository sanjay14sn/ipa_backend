import { Injectable } from "@nestjs/common";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { StudentLevelProgressionService } from "@students/application/services/student-level-progression.service";
import { CITrainingReadFacade } from "@ci-training/application/services/ci-training-read.facade";
import { AcademicCatalogReadFacade } from "@academic-catalog/application/services/academic-catalog-read.facade";
import {
  CertificateIneligibleInstructorError,
  CertificateStudentMismatchError,
  CertificateCompletionDateError,
  CertificateStudentNotEligibleError,
} from "../../certification.errors";
import { BulkCertificateRequestDto } from "../dto/bulk-certificate-request.dto";
import { StudentsReadFacade } from "@students/application/facades/students-read.facade";
import { TransactionService } from "@infra/database/transaction.service";

const NOT_ELIGIBLE_MESSAGE = "Student not eligible for certificate request";

export interface BulkCertificateRequestResult {
  succeeded: number[];
  failed: Array<{ studentId: number; error: string }>;
}

@Injectable()
export class CertificateIssuanceService {
  constructor(
    private readonly progression: StudentLevelProgressionService,
    private readonly students: StudentsReadFacade,
    private readonly ciTrainingReads: CITrainingReadFacade,
    private readonly catalog: AcademicCatalogReadFacade,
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
  ): Promise<BulkCertificateRequestResult> {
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

    // 3a. Validate marks against each level's pass mark from the academic catalog
    const levelIds = [...new Set(dto.groups.map((g) => g.levelId))];
    const passMarkByLevel = await this.catalog.findPassMarksByLevelIds(levelIds);
    const marksFailed: Array<{ studentId: number; error: string }> = [];
    const eligibleGroups = dto.groups
      .map((group) => {
        const passMark = passMarkByLevel.get(group.levelId) ?? 0;
        const eligibleStudents = group.students.filter((s) => {
          const marks = s.marksObtained;
          if (marks == null || marks < passMark) {
            marksFailed.push({
              studentId: s.studentId,
              error: NOT_ELIGIBLE_MESSAGE,
            });
            return false;
          }
          return true;
        });
        return { ...group, students: eligibleStudents };
      })
      .filter((group) => group.students.length > 0);

    const totalRequested = dto.groups.reduce((n, g) => n + g.students.length, 0);
    if (marksFailed.length === totalRequested) {
      if (totalRequested === 1) {
        throw new CertificateStudentNotEligibleError();
      }
      return { succeeded: [], failed: marksFailed };
    }

    // 3b. Validate completion dates against each eligible student's course-duration window
    const allCompletionDates = eligibleGroups.flatMap((g) =>
      g.students.map((s) => ({ studentId: s.studentId, completionDate: s.completionDate })),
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

    if (!eligibleGroups.length) {
      return { succeeded: [], failed: marksFailed };
    }

    // 4. Persist eligible groups in a single transaction
    await this.tx.run(async (transaction) =>
      this.progression.bulkRequestCertificate(franchiseeId, franchiseId, { groups: eligibleGroups }, {
        transaction,
      }),
    );

    const succeeded = eligibleGroups.flatMap((g) => g.students.map((s) => s.studentId));
    return { succeeded, failed: marksFailed };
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
  ): Promise<{
    succeeded: number[];
    failed: Array<{ certificateId: number; error: string }>;
  }> {
    const succeeded: number[] = [];
    const failed: Array<{ certificateId: number; error: string }> = [];
    for (const id of ids) {
      try {
        await this.approveCertificate(id, adminId);
        succeeded.push(id);
      } catch (e) {
        // Carry the reason (audit F19), mirroring bulkRequestCertificate's
        // `failed: [{studentId, error}]` shape above.
        failed.push({
          certificateId: id,
          error: e instanceof Error ? e.message : String(e),
        });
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
