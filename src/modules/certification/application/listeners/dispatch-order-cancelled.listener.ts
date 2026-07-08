import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  CertificateDispatchRevertedEvent,
  OrderManagementOrderCancelledEvent,
} from "@shared/events/domain-events.classes";
import { OrderType } from "@shared/enums/domain.enums";
import { EventPublisher } from "@shared/events/event-publisher";
import { StudentLevelCertificateRepository } from "@students/infrastructure/repositories/student-level-certificate.repository";

/**
 * When a CERTIFICATE_DISPATCH order is cancelled, revert every certificate that
 * was stamped DISPATCHED via that order back to NOT_DISPATCHED. The PDF still
 * exists (`certificateStatus` stays ISSUED) — only the physical hand-off is
 * undone, making the certs re-eligible for a future dispatch.
 *
 * Runs asynchronously after the cancellation commits (transactional outbox
 * pattern). Cannot fail the cancellation. Idempotent on replay: the WHERE
 * filter only matches DISPATCHED rows, so a second invocation updates 0 rows
 * and emits no events. Certs concurrently re-attached to a different order
 * between cancel-commit and listener-fire are correctly skipped.
 */
@Injectable()
export class DispatchOrderCancelledListener {
  private readonly log = new Logger(DispatchOrderCancelledListener.name);

  constructor(
    private readonly certs: StudentLevelCertificateRepository,
    private readonly events: EventPublisher,
  ) {}

  @OnEvent(DomainEvent.ORDER_MANAGEMENT_ORDER_CANCELLED, { async: true, suppressErrors: false })
  async handle(event: OrderManagementOrderCancelledEvent): Promise<void> {
    // Filter early — this BC only cares about certificate-dispatch orders.
    if (event.orderType !== OrderType.CERTIFICATE_DISPATCH) return;

    try {
      const rows = await this.certs.findByDispatchOrderId(event.orderId);
      if (!rows.length) return;

      const affected = await this.certs.revertDispatchByOrderId(event.orderId);
      if (affected > 0) {
        const now = new Date();
        for (const row of rows) {
          const payload = new CertificateDispatchRevertedEvent(
            row.id,
            row.progressionId,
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
              `dispatch-reverted emit failed for certificate ${row.id}: ${e}`,
            );
          }
        }
      }
    } catch (e) {
      this.log.error(
        `Revert dispatch for cancelled order ${event.orderId} failed: ${e}`,
      );
    }
  }
}
