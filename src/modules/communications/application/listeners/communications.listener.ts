import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { ConfigService } from "@nestjs/config";
import { MailService } from "@infra/mail/mail.service";
import { FranchiseeRepository } from "@partner-identity/infrastructure/repositories/franchisee.repository";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  CourseInstructorCredentialsIssuedEvent,
  FranchiseActivatedEvent,
  FranchiseApplicationSubmittedEvent,
  FranchiseeCredentialsIssuedEvent,
  FranchiseRejectedEvent,
  ReceivablesInstallmentOverdueEvent,
} from "@shared/events/domain-events.classes";

/**
 * Mailing for franchise lifecycle events. In-app notifications remain on
 * {@link NotificationEventListener} until fully consolidated.
 */
@Injectable()
export class CommunicationsEventListener {
  private readonly log = new Logger(CommunicationsEventListener.name);

  constructor(
    private readonly mail: MailService,
    private readonly config: ConfigService,
    private readonly franchisees: FranchiseeRepository,
  ) {}

  private loginUrl(): string {
    return (
      this.config.get<string>("franchiseeLoginUrl") ??
      "http://localhost:3000/login"
    );
  }

  private ciLoginUrl(): string {
    return (
      this.config.get<string>("courseInstructorLoginUrl") ??
      "http://localhost:3000/ci/login"
    );
  }

  private async franchiseeEmail(franchiseeId: number): Promise<string | null> {
    const franchisee = await this.franchisees.findById(franchiseeId);
    const raw = franchisee?.get({ plain: true }) as
      | { email?: string | null }
      | undefined;
    const email = raw?.email?.trim();
    return email ? email : null;
  }

  @OnEvent(DomainEvent.FRANCHISE_APPLICATION_SUBMITTED, { async: true, suppressErrors: false })
  async onApplicationSubmitted(event: FranchiseApplicationSubmittedEvent) {
    const to = event.franchiseeEmail?.trim();
    if (!to) return;
    const year = new Date().getFullYear();
    const subject = "Your Ideal Play Abacus franchise application";
    const html = `
<p>Dear ${event.franchiseeName},</p>
<p>Thank you for applying. Your franchise application has been received.</p>
<p>Our team will review your application and contact you about the next step.</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
    try {
      await this.mail.sendMail(to, subject, html);
    } catch (e) {
      this.log.warn(`application acknowledgement email failed: ${e}`);
    }
  }

  @OnEvent(DomainEvent.FRANCHISEE_CREDENTIALS_ISSUED, { async: true, suppressErrors: false })
  async onCredentialsIssued(event: FranchiseeCredentialsIssuedEvent) {
    this.log.log(
      `[FRANCHISEE_CREDENTIALS_ISSUED] event received for franchiseeId ${event.franchiseeId}`,
    );
    const to = event.franchiseeEmail?.trim();
    if (!to) {
      this.log.warn(
        "[FRANCHISEE_CREDENTIALS_ISSUED] skipped: no email on event",
      );
      return;
    }
    const year = new Date().getFullYear();
    const subject = "Your Ideal Play Abacus franchise portal credentials";
    const html = `
<p>Dear ${event.franchiseeName},</p>
<p>Your agreement is ready and your franchisee portal access has been enabled.</p>
<p><strong>Email:</strong> ${to}<br/>
<strong>Temporary password:</strong> ${event.plainPassword}</p>
<p><a href="${this.loginUrl()}">Log in to the franchisee portal</a></p>
<p>Please review and sign your agreement first. Payment will be available after signing.</p>
<p>Please change your password after first login.</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
    try {
      await this.mail.sendMail(to, subject, html);
      this.log.log(
        `[FRANCHISEE_CREDENTIALS_ISSUED] credential email sent for franchiseeId ${event.franchiseeId}`,
      );
    } catch (e) {
      this.log.error(
        `[FRANCHISEE_CREDENTIALS_ISSUED] credential email failed: ${e}`,
      );
    }
  }

  @OnEvent(DomainEvent.COURSE_INSTRUCTOR_CREDENTIALS_ISSUED, { async: true, suppressErrors: false })
  async onCourseInstructorCredentialsIssued(
    event: CourseInstructorCredentialsIssuedEvent,
  ) {
    const to = event.email?.trim();
    if (!to) return;
    const year = new Date().getFullYear();
    const subject = "Your Ideal Play Abacus CI portal credentials";
    const html = `
<p>Dear Course Instructor,</p>
<p>Your CI portal access has been enabled.</p>
<p><strong>Instructor code:</strong> ${event.instructorCode}<br/>
<strong>Email:</strong> ${to}<br/>
<strong>Temporary password:</strong> ${event.plainPassword}</p>
<p><a href="${this.ciLoginUrl()}">Log in to the CI portal</a></p>
<p>Please change your password after first login.</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
    try {
      await this.mail.sendMail(to, subject, html);
    } catch (e) {
      this.log.warn(`course instructor credential email failed: ${e}`);
    }
  }

  @OnEvent(DomainEvent.FRANCHISE_REJECTED, { async: true, suppressErrors: false })
  async onRejected(event: FranchiseRejectedEvent) {
    const to = event.franchiseeEmail?.trim();
    if (!to) return;
    const subject = "Franchise application update";
    const html = `
<p>Dear ${event.franchiseeName},</p>
<p>Your franchise application was not approved at this time.</p>
<p><strong>Reason:</strong> ${event.rejectionReason}</p>
<p>If you have questions, please contact support.</p>
    `.trim();
    try {
      await this.mail.sendMail(to, subject, html);
    } catch (e) {
      this.log.warn(`rejection email failed: ${e}`);
    }
  }

  @OnEvent(DomainEvent.FRANCHISE_ACTIVATED, { async: true, suppressErrors: false })
  async onActivated(event: FranchiseActivatedEvent) {
    const to = event.franchiseeEmail?.trim();
    if (!to) return;
    const subject = "Welcome - your franchise is active";
    const html = `
<p>Dear ${event.franchiseeName},</p>
<p>Congratulations! Your franchise <strong>${event.franchiseName}</strong> is now active.</p>
<p><a href="${this.loginUrl()}">Open the franchisee portal</a></p>
    `.trim();
    try {
      await this.mail.sendMail(to, subject, html);
    } catch (e) {
      this.log.warn(`welcome email failed: ${e}`);
    }
  }

  @OnEvent(DomainEvent.RECEIVABLES_INSTALLMENT_OVERDUE, { async: true, suppressErrors: false })
  async onInstallmentOverdue(event: ReceivablesInstallmentOverdueEvent) {
    const to = await this.franchiseeEmail(event.franchiseeId);
    if (!to) return;

    const subject = "Installment overdue";
    const dueDate = event.dueAt.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    });
    const html = `
<p>Your ${event.label} for franchise ${event.franchiseId} is overdue.</p>
<p><strong>Due date:</strong> ${dueDate}<br/>
<strong>Days past due:</strong> ${event.daysPastDue}</p>
<p>Please complete the payment to avoid agreement hold.</p>
<p><a href="${this.loginUrl()}">Open the franchisee portal</a></p>
    `.trim();

    try {
      await this.mail.sendMail(to, subject, html);
    } catch (e) {
      this.log.warn(`installment overdue email failed: ${e}`);
    }
  }
}
