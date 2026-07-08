import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  FranchiseApprovedEvent,
  AgreementDraftReadyEvent,
} from "@shared/events/domain-events.classes";
import { AgreementsService } from "../services/agreements.service";
import { AgreementsEventEmitter } from "../../events/agreements.emitter";

@Injectable()
export class FranchiseApprovedListener {
  private readonly logger = new Logger(FranchiseApprovedListener.name);

  constructor(
    private readonly agreements: AgreementsService,
    private readonly agreementsEmitter: AgreementsEventEmitter,
  ) {}

  @OnEvent(DomainEvent.FRANCHISE_APPROVED, { async: true, suppressErrors: false })
  async handleFranchiseApproved(event: FranchiseApprovedEvent) {
    if (event.draftId == null) return;
    try {
      await this.agreements.sendForSignature(event.draftId, event.approvedBy);
      await this.agreementsEmitter.emitAgreementDraftReady(
        new AgreementDraftReadyEvent(
          event.franchiseId,
          event.franchiseeId,
          event.draftId,
        ),
      );
    } catch (err) {
      this.logger.error(
        `Failed to send agreement ${event.draftId} for signature after FRANCHISE_APPROVED`,
        err,
      );
    }
  }
}
