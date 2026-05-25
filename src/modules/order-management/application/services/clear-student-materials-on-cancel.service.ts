import { Injectable, Logger } from "@nestjs/common";
import { OrderManagementOrderCancelledEvent } from "@shared/events/domain-events.classes";
import { OrderLineRepository } from "../../infrastructure/repositories/order-line.repository";
import { OrderRepository } from "../../infrastructure/repositories/order.repository";
import { studentIdsFromInvoicePreview } from "../utils/invoice-preview-participants";
import { StudentLevelProgressionRepository } from "@students/infrastructure/repositories/student-level-progression.repository";
import { StudentRepository } from "@students/infrastructure/repositories/student.repository";

@Injectable()
export class ClearStudentMaterialsOnCancelService {
  private readonly logger = new Logger(
    ClearStudentMaterialsOnCancelService.name,
  );

  constructor(
    private readonly orders: OrderRepository,
    private readonly orderLines: OrderLineRepository,
    private readonly progressions: StudentLevelProgressionRepository,
    private readonly students: StudentRepository,
  ) {}

  async execute(event: OrderManagementOrderCancelledEvent): Promise<void> {
    const orderId = event.orderId;

    // Load order lines for direct studentId links (legacy / non-unified orders)
    const lines = await this.orderLines.findByOrderId(orderId);
    const fromLines = lines
      .map((line) => line.studentId)
      .filter((id): id is number => id != null);

    // Load the order to extract student IDs from the frozen invoicePreview snapshot
    // (unified orders club lines and store participants in invoicePreview.studentGroups)
    const order = await this.orders.findAggregateById(orderId);
    const fromPreview = studentIdsFromInvoicePreview(
      order?.toProps().invoicePreview as
        | Record<string, unknown>
        | null
        | undefined,
    );

    const studentIds = [...new Set([...fromLines, ...fromPreview])];
    if (!studentIds.length) return;

    // Resolve each student's current levelId
    const studentRows = await this.students.findByIds(studentIds);
    if (!studentRows.length) return;

    const levelIds = [...new Set(studentRows.map((s) => s.levelId))];

    try {
      await this.progressions.clearMaterialsOrdered(studentIds, levelIds);
    } catch (e) {
      this.logger.warn(
        `Failed to clear materialsOrdered for order ${orderId}: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
}
