import { Injectable } from "@nestjs/common";
import { StudentsReadFacade } from "@students/application/facades/students-read.facade";
import { CourseInstructorReadFacade } from "@course-instructor/application/services/course-instructor-read.facade";
import { OrderRepository } from "@order-management/infrastructure/repositories/order.repository";

/**
 * Franchisee-portal dashboard counters, composed from each owning context's
 * read port (students, course-instructor, order-management). Replaces the old
 * four-model reach-in statistics repository; the response shape is unchanged.
 */
@Injectable()
export class FranchiseeDashboardService {
  constructor(
    private readonly students: StudentsReadFacade,
    private readonly courseInstructors: CourseInstructorReadFacade,
    private readonly orders: OrderRepository,
  ) {}

  async getStats(franchiseId: string) {
    const [{ studentTotal, certTotal, certPending }, { ciTotal, ciPending }, orderTotal] =
      await Promise.all([
        this.students.getDashboardCounts(franchiseId),
        this.courseInstructors.getCounts(franchiseId),
        this.orders.countForFranchise(franchiseId),
      ]);

    return {
      students: { total: studentTotal, active: studentTotal, pending: 0 },
      courseInstructors: {
        total: ciTotal,
        active: ciTotal - ciPending,
        pending: ciPending,
      },
      orders: { total: orderTotal, active: orderTotal, pending: 0 },
      certificates: {
        total: certTotal,
        active: certTotal - certPending,
        pending: certPending,
      },
    };
  }
}
