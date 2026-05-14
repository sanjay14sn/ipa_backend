import { Injectable, Logger } from '@nestjs/common';
import { OrderType } from '@shared/enums/domain.enums';
import { OrderManagementOrderCancelledEvent } from '@shared/events/domain-events.classes';
import { OrderLineRepository } from '../../infrastructure/repositories/order-line.repository';
import { StudentLevelProgressionRepository } from '@students/infrastructure/repositories/student-level-progression.repository';
import { StudentRepository } from '@students/infrastructure/repositories/student.repository';

@Injectable()
export class ClearStudentMaterialsOnCancelService {
  private readonly logger = new Logger(ClearStudentMaterialsOnCancelService.name);

  constructor(
    private readonly orderLines: OrderLineRepository,
    private readonly progressions: StudentLevelProgressionRepository,
    private readonly students: StudentRepository,
  ) {}

  async execute(event: OrderManagementOrderCancelledEvent): Promise<void> {
    if (event.orderType !== OrderType.STUDENT_LEVEL_REQUEST) return;

    const orderId = event.orderId;

    // Load all order lines for this order to find which students were on it
    const lines = await this.orderLines.findByOrderId(orderId);
    const studentIds = [
      ...new Set(
        lines
          .map((line) => line.studentId)
          .filter((id): id is number => id != null),
      ),
    ];

    if (!studentIds.length) return;

    // Look up each student's current levelId
    const studentRows = await this.students.findByIds(studentIds);
    if (!studentRows.length) return;

    const levelIds = [...new Set(studentRows.map((s: any) => s.levelId))];

    try {
      await this.progressions.clearMaterialsOrdered(studentIds, levelIds);
    } catch (e) {
      this.logger.warn(
        `Failed to clear materialsOrdered for order ${orderId}: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
}
