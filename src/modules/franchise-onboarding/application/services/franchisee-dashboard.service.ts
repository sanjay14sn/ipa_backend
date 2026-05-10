import { Inject, Injectable } from '@nestjs/common';
import { Sequelize } from '@sequelize/core';

@Injectable()
export class FranchiseeDashboardService {
  constructor(@Inject('SEQUELIZE') private readonly sequelize: Sequelize) {}

  async getStats(franchiseId: string) {
    const [studentTotal, ciTotal, ciPending, orderTotal, certTotal, certPending] =
      await Promise.all([
        this.sequelize.query(
          `SELECT COUNT(*) as cnt FROM students WHERE "franchiseId" = :franchiseId`,
          { replacements: { franchiseId }, type: 'SELECT' },
        ).then((r: any) => Number((r[0] as any)?.cnt ?? 0)),
        this.sequelize.query(
          `SELECT COUNT(*) as cnt FROM course_instructor WHERE "franchiseId" = :franchiseId`,
          { replacements: { franchiseId }, type: 'SELECT' },
        ).then((r: any) => Number((r[0] as any)?.cnt ?? 0)),
        this.sequelize.query(
          `SELECT COUNT(*) as cnt FROM course_instructor WHERE "franchiseId" = :franchiseId AND status = 'Pending'`,
          { replacements: { franchiseId }, type: 'SELECT' },
        ).then((r: any) => Number((r[0] as any)?.cnt ?? 0)),
        this.sequelize.query(
          `SELECT COUNT(*) as cnt FROM orders WHERE "franchiseId" = :franchiseId`,
          { replacements: { franchiseId }, type: 'SELECT' },
        ).then((r: any) => Number((r[0] as any)?.cnt ?? 0)),
        this.sequelize.query(
          `SELECT COUNT(*) as cnt
 FROM student_level_progressions slp
 JOIN students s ON s.id = slp."studentId"
 WHERE s."franchiseId" = :franchiseId
   AND slp."certificateStatus" != 'NONE'`,
          { replacements: { franchiseId }, type: 'SELECT' },
        ).then((r: any) => Number((r[0] as any)?.cnt ?? 0)),
        this.sequelize.query(
          `SELECT COUNT(*) as cnt
 FROM student_level_progressions slp
 JOIN students s ON s.id = slp."studentId"
 WHERE s."franchiseId" = :franchiseId
   AND slp."certificateStatus" = 'PENDING'`,
          { replacements: { franchiseId }, type: 'SELECT' },
        ).then((r: any) => Number((r[0] as any)?.cnt ?? 0)),
      ]);

    return {
      students: { total: studentTotal, active: studentTotal, pending: 0 },
      courseInstructors: { total: ciTotal, active: ciTotal - ciPending, pending: ciPending },
      orders: { total: orderTotal, active: orderTotal, pending: 0 },
      certificates: { total: certTotal, active: certTotal - certPending, pending: certPending },
    };
  }
}
