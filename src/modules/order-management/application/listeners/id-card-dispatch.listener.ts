import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { IdCardIssuedEvent } from "@shared/events/domain-events.classes";
import { CreateDispatchOrderService } from "../services/create-dispatch-order.service";

@Injectable()
export class IdCardDispatchListener {
  private readonly log = new Logger(IdCardDispatchListener.name);

  constructor(private readonly createDispatch: CreateDispatchOrderService) {}

  @OnEvent(DomainEvent.ID_CARD_ISSUED, { async: true })
  async handle(event: IdCardIssuedEvent): Promise<void> {
    try {
      await this.createDispatch.executeForIdCard(event);
    } catch (e) {
      this.log.error(
        `ID card dispatch failed for student ${event.studentId}: ${e}`,
      );
    }
  }
}
