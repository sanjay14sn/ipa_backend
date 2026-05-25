import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "../../../../shared-kernel/events/domain-events.enum";
import { CertificateIssuedEvent } from "../../../../shared-kernel/events/domain-events.classes";
import { MailService } from "../../../../infrastructure/mail/mail.service";
import { FranchiseeRepository } from "@partner-identity/infrastructure/repositories/franchisee.repository";

@Injectable()
export class CertificateIssuedListener {
  private readonly log = new Logger(CertificateIssuedListener.name);

  constructor(
    private readonly mail: MailService,
    private readonly franchisees: FranchiseeRepository,
  ) {}

  @OnEvent(DomainEvent.CERTIFICATION_CERTIFICATE_ISSUED, { async: true })
  async onCertificateIssued(event: CertificateIssuedEvent) {
    const year = new Date().getFullYear();
    const subject = `Certificate Issued - ${event.studentName}`;
    const attachment = this.buildCertificateAttachment(
      event.certificateId,
      event.pdfBuffer,
    );

    const body = (recipientLabel: string) =>
      `
<p>Dear ${recipientLabel},</p>
<p>The certificate for <strong>${event.studentName}</strong> has been issued on ${event.issueDate}.</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();

    if (event.studentEmail) {
      try {
        await this.mail.sendMail(
          event.studentEmail,
          subject,
          body(event.studentName),
          {
            attachments: attachment ? [attachment] : undefined,
          },
        );
      } catch (e) {
        this.log.warn(
          `Certificate issued email to student ${event.studentId} failed: ${e}`,
        );
      }
    }

    const franchiseeEmail = await this.loadFranchiseeEmail(event.franchiseeId);
    if (franchiseeEmail) {
      try {
        await this.mail.sendMail(franchiseeEmail, subject, body("Franchisee"), {
          attachments: attachment ? [attachment] : undefined,
        });
      } catch (e) {
        this.log.warn(
          `Certificate issued email to franchisee ${event.franchiseeId} failed: ${e}`,
        );
      }
    }
  }

  private async loadFranchiseeEmail(
    franchiseeId: number,
  ): Promise<string | null> {
    const franchisee = await this.franchisees.findById(franchiseeId);
    const raw = franchisee?.get({ plain: true }) as
      | { email?: string | null }
      | undefined;
    const email = raw?.email?.trim();
    return email ? email : null;
  }

  private buildCertificateAttachment(
    certificateId: number,
    pdfBuffer: Buffer | null,
  ) {
    if (!pdfBuffer) return null;
    return {
      filename: `certificate-${certificateId}.pdf`,
      content: pdfBuffer,
      contentType: "application/pdf",
    };
  }
}
