import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { AgreementSignedEvent } from "@shared/events/domain-events.classes";
import { AgreementScheduleBPdfService } from "../services/agreement-schedule-b-pdf.service";
import { AgreementsService } from "../services/agreements.service";
import { AgreementSignatureAuditService } from "../services/agreement-signature-audit.service";
import { AgreementSignatureAuditRepository } from "../../infrastructure/repositories/agreement-signature-audit.repository";

/**
 * After an agreement is signed, render the Schedule-B PDF once and record its
 * SHA-256 hash on the latest audit row. This produces the integrity-pillar
 * fingerprint required by ESIGN / UETA / eIDAS: anyone can later regenerate
 * the PDF and verify it matches the hash captured at signing time.
 *
 * Runs asynchronously so the signing request itself stays fast. Puppeteer
 * rendering is the expensive step.
 */
@Injectable()
export class RecordSignedPdfHashListener {
  private readonly logger = new Logger(RecordSignedPdfHashListener.name);

  constructor(
    private readonly agreements: AgreementsService,
    private readonly scheduleB: AgreementScheduleBPdfService,
    private readonly audit: AgreementSignatureAuditService,
    private readonly auditRepo: AgreementSignatureAuditRepository,
  ) {}

  @OnEvent(DomainEvent.AGREEMENT_SIGNED, { async: true })
  async handle(event: AgreementSignedEvent) {
    try {
      const audit = await this.auditRepo.findLatestForAgreement(
        "franchisee_agreement",
        event.agreementId,
      );
      if (!audit?.id) return;
      const agreement = await this.agreements.getAgreementForFranchisee(
        event.agreementId,
        event.franchiseeId,
      );
      const pdf = await this.scheduleB.buildBuffer(agreement);
      await this.audit.recordDocumentHashAfter(audit.id, Buffer.from(pdf));
    } catch (err) {
      this.logger.error(
        `Failed to record post-sign PDF hash for agreement ${event.agreementId}`,
        err instanceof Error ? err.stack : err,
      );
    }
  }
}
