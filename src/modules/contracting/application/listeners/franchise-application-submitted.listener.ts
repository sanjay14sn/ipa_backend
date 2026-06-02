import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { FranchiseApplicationSubmittedEvent } from "@shared/events/domain-events.classes";
import { AgreementsService } from "../services/agreements.service";
import { TransactionService } from "@infra/database/transaction.service";
import { BulkCreateDraftAgreementsRow } from "../dto/agreements-service.inputs";

/**
 * When a public franchise application (the enquiry form) is submitted, the
 * franchise + franchisee rows are created but no agreement exists yet. The
 * approval flow and the admin application view both key off the draft
 * agreement to identify the requested program and set payroll terms, so a
 * Draft NEW_FRANCHISE agreement must be created up front — mirroring the
 * authenticated `applyForFranchise` path, which creates one inline.
 *
 * The authenticated path creates a single draft per `programId`; this listener
 * uses the existing bulk insert so a multi-program application is also covered.
 * Runs async so a draft-creation hiccup never blocks the applicant's submission.
 */
@Injectable()
export class FranchiseApplicationSubmittedListener {
  private readonly logger = new Logger(
    FranchiseApplicationSubmittedListener.name,
  );

  constructor(
    private readonly agreements: AgreementsService,
    private readonly transactionService: TransactionService,
  ) {}

  @OnEvent(DomainEvent.FRANCHISE_APPLICATION_SUBMITTED, { async: true })
  async handle(event: FranchiseApplicationSubmittedEvent): Promise<void> {
    if (!event.programIds?.length) return;

    const rows: BulkCreateDraftAgreementsRow[] = event.programIds.map(
      (programId) => ({
        franchiseId: event.franchiseId,
        franchiseeId: event.franchiseeId,
        programId,
        title: `Franchise Agreement ${event.franchiseId}`,
      }),
    );

    try {
      await this.transactionService.run((t) =>
        this.agreements.bulkCreateDraftAgreements(rows, t),
      );
    } catch (err) {
      this.logger.error(
        `Failed to create draft agreement(s) for franchise ${event.franchiseId} after FRANCHISE_APPLICATION_SUBMITTED`,
        err as Error,
      );
    }
  }
}
