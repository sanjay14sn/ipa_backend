import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { IdCardIssuedEvent } from "@shared/events/domain-events.classes";
import { EventIdempotencyRepository } from "@shared/repository/event-idempotency.repository";
import { CreateDispatchOrderService } from "../services/create-dispatch-order.service";

@Injectable()
export class IdCardDispatchListener {
  constructor(
    private readonly createDispatch: CreateDispatchOrderService,
    private readonly idempotency: EventIdempotencyRepository,
  ) {}

  /**
   * No internal try/catch (audit F27): a failure must propagate so the outbox
   * row is marked FAILED and the relay retries — the old log-and-swallow left
   * the student terminally "Issued" with no dispatch order and no re-fire.
   *
   * Check-first / record-after idempotency: the tombstone is written only
   * once the dispatch order exists, so a crash in between yields at worst one
   * visible duplicate on redelivery — preferred over silent loss.
   *
   * NOTE: the key is studentId because issue is a one-way Requested→Issued
   * transition today. If a re-issue flow is ever added, this key must gain a
   * nonce (e.g. issue timestamp), or re-issues will be silently dropped.
   */
  @OnEvent(DomainEvent.ID_CARD_ISSUED, { async: true, suppressErrors: false })
  async handle(event: IdCardIssuedEvent): Promise<void> {
    if (
      await this.idempotency.has(
        DomainEvent.ID_CARD_ISSUED,
        String(event.studentId),
      )
    ) {
      return;
    }
    await this.createDispatch.executeForIdCard(event);
    await this.idempotency.recordOnce(
      DomainEvent.ID_CARD_ISSUED,
      String(event.studentId),
    );
  }
}
