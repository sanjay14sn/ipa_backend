import { Injectable } from "@nestjs/common";
import { FranchiseeStatisticsRepository } from "../../infrastructure/repositories/franchisee-statistics.repository";

@Injectable()
export class FranchiseeDashboardService {
  constructor(private readonly stats: FranchiseeStatisticsRepository) {}

  async getStats(franchiseId: string) {
    const {
      studentTotal,
      ciTotal,
      ciPending,
      orderTotal,
      certTotal,
      certPending,
    } = await this.stats.getStats(franchiseId);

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
