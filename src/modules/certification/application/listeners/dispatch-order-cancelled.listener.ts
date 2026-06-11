import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  CertificateDispatchRevertedEvent,
  OrderManagementOrderCancelledEvent,
} from "@shared/events/domain-events.classes";
import { OrderType } from "@shared/enums/domain.enums";
import { EventPublisher } from "@shared/events/event-publisher";
import { StudentLevelProgressionRepository } from "@students/infrastructure/repositories/student-level-progression.repository";
import { StudentStreamCertificationRepository } from "../../infrastructure/repositories/student-stream-certification.repository";

/**
 * When a CERTIFICATE_DISPATCH order is cancelled, revert every SLP row that
 * was stamped DISPATCHED via that order back to NOT_DISPATCHED. The PDF still
 * exists (`certificateStatus` stays ISSUED) — only the physical hand-off is
 * undone, making the rows re-eligible for a future dispatch.
 *
 * Runs asynchronously after the cancellation commits (transactional outbox
 * pattern). Cannot fail the cancellation. Idempotent on replay: the WHERE
 * filter only matches DISPATCHED rows, so a second invocation updates 0 rows
 * and emits no events. Rows that were concurrently re-attached to a different
 * order between cancel-commit and listener-fire are correctly skipped.
 */
@Injectable()
export class DispatchOrderCancelledListener {
  private readonly log = new Logger(DispatchOrderCancelledListener.name);

  constructor(
    private readonly progressions: StudentLevelProgressionRepository,
    private readonly events: EventPublisher,
    private readonly streamCertifications: StudentStreamCertificationRepository,
  ) {}

  @OnEvent(DomainEvent.ORDER_MANAGEMENT_ORDER_CANCELLED, { async: true })
  async handle(event: OrderManagementOrderCancelledEvent): Promise<void> {
    // Filter early — this BC only cares about certificate-dispatch orders.
    if (event.orderType !== OrderType.CERTIFICATE_DISPATCH) return;

    try {
      const rows = await this.progressions.findByDispatchOrderId(event.orderId);

      if (rows.length) {
        const affected = await this.progressions.revertDispatchByOrderId(
          event.orderId,
        );
        if (affected > 0) {
          const now = new Date();
          for (const row of rows) {
            const payload = new CertificateDispatchRevertedEvent(
              row.id,
              row.studentId,
              event.orderId,
              now,
              "ORDER_CANCELLED",
            );
            try {
              await this.events.publish(
                DomainEvent.CERTIFICATION_CERTIFICATE_DISPATCH_REVERTED,
                payload,
              );
            } catch (e) {
              this.log.warn(
                `dispatch-reverted emit failed for progression ${row.id}: ${e}`,
              );
            }
          }
        }
      }

      // Stream certificates attached to the cancelled order revert the same
      // way. No domain event — no consumers exist for stream-cert reverts yet.
      const streamReverted =
        await this.streamCertifications.revertDispatchByOrderId(event.orderId);
      if (streamReverted > 0) {
        this.log.log(
          `Reverted ${streamReverted} stream certificate dispatch(es) for cancelled order ${event.orderId}`,
        );
      }
    } catch (e) {
      this.log.error(
        `Revert dispatch for cancelled order ${event.orderId} failed: ${e}`,
      );
    }
  }
}
