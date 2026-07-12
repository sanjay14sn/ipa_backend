import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { AgreementSignedEvent } from "@shared/events/domain-events.classes";
import { AgreementKind } from "@shared/enums/domain.enums";
import { resolveProjectRoot } from "@infra/paths/project-root";
import { AgreementScheduleBPdfService } from "../services/agreement-schedule-b-pdf.service";
import { AgreementsService } from "../services/agreements.service";
import { AgreementSignatureAuditService } from "../services/agreement-signature-audit.service";
import { AgreementSignatureAuditRepository } from "../../infrastructure/repositories/agreement-signature-audit.repository";
import { AgreementRepository } from "../../infrastructure/repositories/agreement.repository";

const SIGNED_PDFS_SUBDIR = "agreement-pdfs";

/**
 * After an agreement is signed, render the Schedule-B PDF once, persist it
 * under `uploads/agreement-pdfs/`, record the path on the agreement, and
 * store the SHA-256 of the persisted bytes on the latest audit row. The
 * stored file is the canonical signed artifact: downloads serve it verbatim
 * and integrity checks (ESIGN / UETA / eIDAS) hash it directly — PDF
 * rendering is not byte-reproducible (creation timestamps, library changes),
 * so verification must never rely on re-rendering.
 *
 * Runs asynchronously so the signing request itself stays fast.
 */
@Injectable()
export class RecordSignedPdfHashListener {
  private readonly logger = new Logger(RecordSignedPdfHashListener.name);

  constructor(
    private readonly agreements: AgreementsService,
    private readonly scheduleB: AgreementScheduleBPdfService,
    private readonly audit: AgreementSignatureAuditService,
    private readonly auditRepo: AgreementSignatureAuditRepository,
    private readonly agreementRepo: AgreementRepository,
  ) {}

  @OnEvent(DomainEvent.AGREEMENT_SIGNED, { async: true, suppressErrors: false })
  async handle(event: AgreementSignedEvent) {
    try {
      // The artifact of record exists once the required set is complete —
      // partial CI signatures don't produce a document yet.
      if (!event.fullySigned) return;
      const agreement = await this.agreements.getAgreementForFranchisee(
        event.agreementId,
        event.franchiseeId,
      );
      const pdf = await this.scheduleB.buildBuffer(agreement);

      // Random suffix: uploads/ is publicly served, so paths must not be
      // guessable from the agreement id alone.
      const filename = `ag-${event.agreementId}-schedule-b-${Date.now()}-${crypto
        .randomBytes(8)
        .toString("hex")}.pdf`;
      const dir = path.join(
        resolveProjectRoot(),
        "uploads",
        SIGNED_PDFS_SUBDIR,
      );
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, filename), pdf);

      // Hash what was actually written — the file is the artifact of record.
      const storedBytes = fs.readFileSync(path.join(dir, filename));
      await this.agreementRepo.updateSignedPdfPath(
        event.agreementId,
        `${SIGNED_PDFS_SUBDIR}/${filename}`,
      );

      const audit = await this.auditRepo.findLatestForAgreement(
        event.kind === AgreementKind.CI
          ? "ci_agreement"
          : "franchisee_agreement",
        event.agreementId,
      );
      if (audit?.id) {
        await this.audit.recordDocumentHashAfter(audit.id, storedBytes);
      }
    } catch (err) {
      this.logger.error(
        `Failed to persist signed PDF for agreement ${event.agreementId}`,
        err instanceof Error ? err.stack : err,
      );
    }
  }
}
