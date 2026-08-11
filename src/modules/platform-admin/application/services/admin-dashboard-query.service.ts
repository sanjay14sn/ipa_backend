import { Injectable } from "@nestjs/common";
import { CiStatus, FranchiseStatus } from "@shared/enums/domain.enums";
import { FranchiseNetworkReadFacade } from "../../../franchise-network/application/services/franchise-network-read.facade";
import { OrderQueryService } from "../../../order-management/application/services/order-query.service";
import { CertificateIssuanceService } from "../../../certification/application/services/certificate-issuance.service";
import { CIService } from "../../../course-instructor/application/services/ci.service";
import { StudentEnrollmentService } from "../../../students/application/services/student-enrollment.service";
import {
  AdminDashboardOverviewDto,
  AdminDashboardStatBucketDto,
} from "../dto/admin-dashboard-overview.dto";
import type { AdminJwtPayload } from "@infra/auth/auth.types";

type PaginatedReadResult = {
  rows?: unknown[];
  total?: number;
};

type FranchiseListRow = {
  franchise?: {
    id?: string;
  };
};

const ACTIVE_ORDER_STATUSES = new Set([
  "Pending payment",
  "Pending allocation",
  "Backordered",
  "Allocated",
  "Ready to ship",
  "Verified",
  "Shipped",
]);

const PENDING_ORDER_STATUSES = new Set([
  "Pending payment",
  "Pending allocation",
  "Backordered",
  "Allocated",
  "Ready to ship",
]);

@Injectable()
export class AdminDashboardQueryService {
  constructor(
    private readonly franchiseNetwork: FranchiseNetworkReadFacade,
    private readonly students: StudentEnrollmentService,
    private readonly courseInstructors: CIService,
    private readonly certifications: CertificateIssuanceService,
    private readonly orders: OrderQueryService,
  ) {}

  async getOverview(
    admin?: AdminJwtPayload,
  ): Promise<AdminDashboardOverviewDto> {
    const franchiseIds = await this.getVisibleFranchiseIds(admin);
    const [franchises, students, courseInstructors, orders, certificates] =
      await Promise.all([
        this.buildFranchiseBucket(admin),
        this.buildStudentBucket(franchiseIds),
        this.buildCourseInstructorBucket(franchiseIds),
        this.buildOrderBucket(franchiseIds),
        this.buildCertificateBucket(franchiseIds),
      ]);

    return {
      franchises,
      students,
      courseInstructors,
      orders,
      certificates,
    };
  }

  private isSuperAdmin(admin?: AdminJwtPayload): boolean {
    return admin?.adminRole === "super";
  }

  private async getVisibleFranchiseIds(
    admin?: AdminJwtPayload,
  ): Promise<string[]> {
    if (!admin || this.isSuperAdmin(admin)) return [];

    const page = await this.franchiseNetwork.listAllForAdmin(
      { page: 1, limit: 10_000 },
      admin,
    );

    return (page.rows ?? [])
      .map((row) => (row as FranchiseListRow).franchise?.id)
      .filter((id): id is string => typeof id === "string" && id.length > 0);
  }

  private async buildFranchiseBucket(
    admin?: AdminJwtPayload,
  ): Promise<AdminDashboardStatBucketDto> {
    // "active" is now derived: franchises with at least one Valid agreement.
    const [total, pending, active] = await Promise.all([
      this.totalFrom(
        this.franchiseNetwork.listAllForAdmin({ page: 1, limit: 1 }, admin),
      ),
      this.totalFrom(
        this.franchiseNetwork.listApplicationsForAdmin(
          {
            page: 1,
            limit: 1,
            status: FranchiseStatus.Pending,
          },
          admin,
        ),
      ),
      this.franchiseNetwork.countOperationalFranchises(admin),
    ]);

    return { total, pending, active };
  }

  private async buildStudentBucket(
    franchiseIds: string[],
  ): Promise<AdminDashboardStatBucketDto> {
    const total = await this.totalAcrossFranchises(
      franchiseIds,
      (franchiseId) =>
        this.students.listForAdmin({ page: 1, limit: 1, franchiseId }),
    );
    return { total, pending: 0, active: total };
  }

  private async buildCourseInstructorBucket(
    franchiseIds: string[],
  ): Promise<AdminDashboardStatBucketDto> {
    // HANDLER-based counts, not the list endpoint's membership-widened
    // franchise filter: a multi-franchise CI attached to several of these
    // franchises must count once (under its owner), or this per-franchise
    // sum double-counts it. Empty franchiseIds means "all" (super admin,
    // matching totalAcrossFranchises) — one unscoped list probe, where each
    // CI row counts exactly once regardless of memberships.
    const sumHandlerCounts = async (status?: CiStatus) => {
      if (franchiseIds.length === 0) {
        const page = await this.courseInstructors.listAllForAdmin({
          page: 1,
          limit: 1,
          ...(status != null ? { status } : {}),
        });
        return page.total;
      }
      const counts = await Promise.all(
        franchiseIds.map((franchiseId) =>
          this.courseInstructors.countForHandlerFranchise(franchiseId, status),
        ),
      );
      return counts.reduce((acc, n) => acc + n, 0);
    };
    const [total, pending, active] = await Promise.all([
      sumHandlerCounts(),
      sumHandlerCounts(CiStatus.Pending),
      // "active" is now derived: CIs whose latest CI agreement is Valid. Empty
      // franchiseIds means "all" (super admin), matching totalAcrossFranchises.
      this.courseInstructors.countOperationalForFranchises(
        franchiseIds.length ? franchiseIds : undefined,
      ),
    ]);

    return { total, pending, active };
  }

  private async buildOrderBucket(
    franchiseIds: string[],
  ): Promise<AdminDashboardStatBucketDto> {
    const results = await this.listOrdersAcrossFranchises(franchiseIds);
    const rows = results.flatMap((result) => result.rows ?? []);
    const total = rows.length;
    const pending = rows.filter((row) =>
      PENDING_ORDER_STATUSES.has(
        String((row as any).adminStatus ?? (row as any).status ?? ""),
      ),
    ).length;
    const active = rows.filter((row) =>
      ACTIVE_ORDER_STATUSES.has(
        String((row as any).adminStatus ?? (row as any).status ?? ""),
      ),
    ).length;

    return { total, pending, active };
  }

  private async buildCertificateBucket(
    franchiseIds: string[],
  ): Promise<AdminDashboardStatBucketDto> {
    const [total, pending] = await Promise.all([
      this.totalCertificatesAcrossFranchises(franchiseIds),
      this.totalCertificatesAcrossFranchises(franchiseIds, "PENDING"),
    ]);

    return {
      total,
      pending,
      active: Math.max(0, total - pending),
    };
  }

  private async totalFrom(
    promise: Promise<PaginatedReadResult>,
  ): Promise<number> {
    return this.totalOf(await promise);
  }

  private async totalAcrossFranchises(
    franchiseIds: string[],
    fetcher: (franchiseId?: string) => Promise<PaginatedReadResult>,
  ): Promise<number> {
    if (franchiseIds.length === 0) {
      return this.totalFrom(fetcher(undefined));
    }

    const totals = await Promise.all(
      franchiseIds.map((franchiseId) => this.totalFrom(fetcher(franchiseId))),
    );
    return totals.reduce((sum, value) => sum + value, 0);
  }

  private async totalCertificatesAcrossFranchises(
    franchiseIds: string[],
    status?: string,
  ): Promise<number> {
    if (franchiseIds.length === 0) {
      return this.totalFrom(
        this.certifications.listForAdmin({
          page: 1,
          limit: 1,
          status,
        }),
      );
    }

    const totals = await Promise.all(
      franchiseIds.map((franchiseId) =>
        this.totalFrom(
          this.certifications.listForFranchise(franchiseId, {
            page: 1,
            limit: 1,
            status,
          }),
        ),
      ),
    );
    return totals.reduce((sum, value) => sum + value, 0);
  }

  private async listOrdersAcrossFranchises(franchiseIds: string[]) {
    if (franchiseIds.length === 0) {
      return [await this.orders.listForAdmin({ page: 1, limit: 10_000 })];
    }

    return Promise.all(
      franchiseIds.map((franchiseId) =>
        this.orders.listForAdmin({ page: 1, limit: 10_000, franchiseId }),
      ),
    );
  }

  private totalOf(result: PaginatedReadResult | null | undefined): number {
    return Number(result?.total ?? result?.rows?.length ?? 0);
  }
}
