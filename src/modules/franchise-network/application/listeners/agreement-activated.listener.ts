import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { AgreementLifecycleEvent } from "@shared/events/domain-events.classes";
import { AgreementKind } from "@shared/enums/domain.enums";
import { EventIdempotencyRepository } from "@shared/repository/event-idempotency.repository";
import { FranchiseNetworkService } from "../services/franchise-network.service";

/**
 * Franchise bookkeeping AFTER an agreement enters force. Agreement
 * activation itself lives with the aggregate owner (contracting's
 * AgreementPaymentListener / signing pipeline); this listener only reacts:
 * a FRANCHISE-kind activation fires the franchise-activated welcome flow.
 * PROGRAM/CI activations need no franchise-side bookkeeping (the agreement's
 * status is the single source of program-scope truth).
 */
@Injectable()
export class AgreementActivatedListener {
  private readonly logger = new Logger(AgreementActivatedListener.name);

  constructor(
    private readonly franchiseNetwork: FranchiseNetworkService,
    private readonly idempotency: EventIdempotencyRepository,
  ) {}

  @OnEvent(DomainEvent.AGREEMENT_ACTIVATED, { async: true })
  async handle(event: AgreementLifecycleEvent): Promise<void> {
    try {
      if (event.kind !== AgreementKind.FRANCHISE) return;
      const fresh = await this.idempotency.recordOnce(
        `${DomainEvent.AGREEMENT_ACTIVATED}:franchise-activated`,
        String(event.agreementId),
      );
      if (!fresh) return;
      await this.franchiseNetwork.activateFranchise(event.franchiseId);
    } catch (e) {
      this.logger.error(
        `franchise activation bookkeeping failed for agreement ${event.agreementId}: ${(e as Error).message}`,
      );
    }
  }
}
