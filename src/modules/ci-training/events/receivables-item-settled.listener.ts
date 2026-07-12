import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { ReceivablesItemSettledEvent } from "@shared/events/domain-events.classes";
import { EventIdempotencyRepository } from "@shared/repository/event-idempotency.repository";
import { CITrainingService } from "../application/services/ci-training.service";

/**
 * Settled (paid OR waived) training-fee receivable -> unlock the covered
 * `ci_training` levels. Replaces the old PAYMENT_CAPTURED handler: settlement
 * is the single money fact ci-training reacts to now.
 */
@Injectable()
export class CITrainingReceivablesItemSettledListener {
  private readonly logger = new Logger(
    CITrainingReceivablesItemSettledListener.name,
  );

  constructor(
    private readonly ciTraining: CITrainingService,
    private readonly idempotency: EventIdempotencyRepository,
  ) {}

  @OnEvent(DomainEvent.RECEIVABLES_ITEM_SETTLED, { async: true })
  async handleItemSettled(event: ReceivablesItemSettledEvent) {
    if (event.kind !== "training-fee" || event.courseInstructorId == null) {
      return;
    }
    try {
      // An item settles exactly once (paid XOR waived, terminal), so the item
      // id alone keys the unlock.
      const firstDelivery = await this.idempotency.recordOnce(
        `${DomainEvent.RECEIVABLES_ITEM_SETTLED}:ci-unlock`,
        String(event.receivableItemId),
      );
      if (!firstDelivery) return;

      await this.ciTraining.unlockLevelsFromSettlement({
        courseInstructorId: event.courseInstructorId,
        receivableItemId: event.receivableItemId,
        metadata: event.metadata as any,
      });
    } catch (error) {
      this.logger.error(
        `Failed to unlock training levels for settled receivable item ${event.receivableItemId} (CI ${event.courseInstructorId}): ${
          error instanceof Error ? error.message : String(error)
        }`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
