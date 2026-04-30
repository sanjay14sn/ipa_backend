import { Injectable } from '@nestjs/common';
import { CiStatus, FranchiseStatus } from '@shared/enums/domain.enums';
import { FranchiseNetworkService } from '../../../franchise-network/application/services/franchise-network.service';
import { OrderQueryService } from '../../../order-management/application/services/order-query.service';
import { CertificationService } from '../../../../contexts/certification/application/services/certification.service';
import { CIService } from '../../../../contexts/course-instructor/application/services/ci.service';
import { StudentService } from '../../../../contexts/students/application/services/student.service';
import {
  AdminDashboardOverviewDto,
  AdminDashboardStatBucketDto,
} from '../dto/admin-dashboard-overview.dto';

type PaginatedReadResult = {
  rows?: unknown[];
  total?: number;
};

const ACTIVE_ORDER_STATUSES = new Set([
  'Pending payment',
  'Pending allocation',
  'Backordered',
  'Allocated',
  'Ready to ship',
  'Verified',
  'Shipped',
]);

const PENDING_ORDER_STATUSES = new Set([
  'Pending payment',
  'Pending allocation',
  'Backordered',
  'Allocated',
  'Ready to ship',
]);

@Injectable()
export class AdminDashboardQueryService {
  constructor(
    private readonly franchiseNetwork: FranchiseNetworkService,
    private readonly students: StudentService,
    private readonly courseInstructors: CIService,
    private readonly certifications: CertificationService,
    private readonly orders: OrderQueryService,
  ) {}

  async getOverview(): Promise<AdminDashboardOverviewDto> {
    const [
      franchises,
      students,
      courseInstructors,
      orders,
      certificates,
    ] = await Promise.all([
      this.buildFranchiseBucket(),
      this.buildStudentBucket(),
      this.buildCourseInstructorBucket(),
      this.buildOrderBucket(),
      this.buildCertificateBucket(),
    ]);

    return {
      franchises,
      students,
      courseInstructors,
      orders,
      certificates,
    };
  }

  private async buildFranchiseBucket(): Promise<AdminDashboardStatBucketDto> {
    const [total, pending, active] = await Promise.all([
      this.totalFrom(
        this.franchiseNetwork.listAllForAdmin({ page: 1, limit: 1 }),
      ),
      this.totalFrom(
        this.franchiseNetwork.listApplicationsForAdmin({
          page: 1,
          limit: 1,
          status: FranchiseStatus.Pending,
        }),
      ),
      this.totalFrom(
        this.franchiseNetwork.listAllForAdmin({
          page: 1,
          limit: 1,
          status: FranchiseStatus.Active,
        }),
      ),
    ]);

    return { total, pending, active };
  }

  private async buildStudentBucket(): Promise<AdminDashboardStatBucketDto> {
    const total = await this.totalFrom(
      this.students.listForAdmin({ page: 1, limit: 1 }),
    );
    return { total, pending: 0, active: total };
  }

  private async buildCourseInstructorBucket(): Promise<AdminDashboardStatBucketDto> {
    const [total, pending, active] = await Promise.all([
      this.totalFrom(
        this.courseInstructors.listAllForAdmin({ page: 1, limit: 1 }),
      ),
      this.totalFrom(
        this.courseInstructors.listAllForAdmin({
          page: 1,
          limit: 1,
          status: CiStatus.Pending,
        }),
      ),
      this.totalFrom(
        this.courseInstructors.listAllForAdmin({
          page: 1,
          limit: 1,
          status: CiStatus.Active,
        }),
      ),
    ]);

    return { total, pending, active };
  }

  private async buildOrderBucket(): Promise<AdminDashboardStatBucketDto> {
    const result = await this.orders.listForAdmin({ page: 1, limit: 10_000 });
    const rows = result.rows ?? [];
    const total = this.totalOf(result);
    const pending = rows.filter((row) =>
      PENDING_ORDER_STATUSES.has(String(row.adminStatus ?? row.status ?? '')),
    ).length;
    const active = rows.filter((row) =>
      ACTIVE_ORDER_STATUSES.has(String(row.adminStatus ?? row.status ?? '')),
    ).length;

    return { total, pending, active };
  }

  private async buildCertificateBucket(): Promise<AdminDashboardStatBucketDto> {
    const [total, pending] = await Promise.all([
      this.totalFrom(
        this.certifications.listAllCertificatesAdmin({ page: 1, limit: 1 }),
      ),
      this.totalFrom(
        this.certifications.listAllCertificatesAdmin({
          page: 1,
          limit: 1,
          status: 'Pending',
        }),
      ),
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

  private totalOf(result: PaginatedReadResult | null | undefined): number {
    return Number(result?.total ?? result?.rows?.length ?? 0);
  }
}
