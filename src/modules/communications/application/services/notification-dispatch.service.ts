import { Inject, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { MailService } from "@infra/mail/mail.service";
import { NotificationRecipientType } from "@shared/enums/domain.enums";
import { FranchiseeRepository } from "@partner-identity/infrastructure/repositories/franchisee.repository";
import {
  COURSE_INSTRUCTOR_READER,
  type CourseInstructorReader,
} from "@course-instructor/index-contracts";
import {
  EmailBuildContext,
  EmailCategory,
  EmailMessage,
  EmailRecipientRef,
  InAppNotificationContent,
  NOTIFICATION_CATALOG,
  NotificationCatalogEntry,
} from "../../domain/notification-catalog";
import { NotificationType } from "../../domain/notification-types";
import { NotificationService } from "./notification.service";

/**
 * Single dispatch funnel for every communication: catalog lookup → in-app
 * rows per resolved recipient + outbound emails. Recipient resolution lives
 * here (admin fanout via NotificationService, franchisee email lookups via
 * the partner-identity repository); content lives in the domain catalog.
 */
@Injectable()
export class NotificationDispatchService {
  private readonly logger = new Logger(NotificationDispatchService.name);

  constructor(
    private readonly notifications: NotificationService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
    private readonly franchisees: FranchiseeRepository,
    @Inject(COURSE_INSTRUCTOR_READER)
    private readonly courseInstructors: CourseInstructorReader,
  ) {}

  async dispatch(type: NotificationType, payload: unknown): Promise<void> {
    const entry = NOTIFICATION_CATALOG[type];
    if (!entry) {
      this.logger.warn(`No catalog entry for notification type ${type}`);
      return;
    }
    if (entry.channels.inApp) await this.dispatchInApp(type, entry, payload);
    if (entry.channels.email) await this.dispatchEmails(type, entry, payload);
  }

  private async dispatchInApp(
    type: NotificationType,
    entry: NotificationCatalogEntry,
    payload: unknown,
  ): Promise<void> {
    if (!entry.build || !entry.recipients) return;
    for (const target of entry.recipients(payload)) {
      // Per-recipient isolation: one failed send must not drop the rest
      // (franchisee + admin fanout of the same fact were independent before).
      try {
        if (target.audience === "all-admins") {
          const content = entry.build(payload, NotificationRecipientType.admin);
          await this.notifications.sendToAllAdmins({
            type,
            title: content.title,
            body: content.body,
            metadata: this.metadataWithAction(content),
          });
        } else {
          const content = entry.build(payload, target.recipientType);
          await this.notifications.send({
            recipientId: target.recipientId,
            recipientType: target.recipientType,
            type,
            title: content.title,
            body: content.body,
            metadata: this.metadataWithAction(content),
          });
        }
      } catch (err) {
        this.logger.error(`${type} in-app notification failed`, err);
      }
    }
  }

  /** Same merge the notification service applied pre-consolidation. */
  private metadataWithAction(
    content: InAppNotificationContent,
  ): Record<string, unknown> | undefined {
    const metadata = content.metadata ?? {};
    const merged = content.action
      ? { ...metadata, action: content.action }
      : metadata;
    return Object.keys(merged).length ? merged : undefined;
  }

  private async dispatchEmails(
    type: NotificationType,
    entry: NotificationCatalogEntry,
    payload: unknown,
  ): Promise<void> {
    if (!entry.buildEmail) return;
    // A builder throw (e.g. a Date-typed field on a relay redelivery) must not
    // escape to safeDispatch and take the in-app channel's logging with it.
    let messages: EmailMessage[];
    try {
      messages = entry.buildEmail(payload, this.emailContext());
    } catch (err) {
      this.logger.error(`${type} email build failed`, err as Error);
      return;
    }
    const bcc = this.bccFor(entry.emailCategory);
    for (const message of messages) {
      const to = await this.resolveEmailAddress(message.recipient);
      if (!to) continue;
      try {
        await this.mail.sendMail(to, message.subject, message.html, {
          bcc,
          ...(message.attachments?.length
            ? { attachments: message.attachments }
            : {}),
        });
      } catch (err) {
        this.logger.warn(`${type} email failed: ${err}`);
      }
    }
  }

  /** Category → internal BCC inbox list; uncategorized falls back to partners. */
  private bccFor(category: EmailCategory | undefined): string[] {
    const key =
      category === "certificates"
        ? "mail.bccCertificates"
        : category === "payments"
          ? "mail.bccPayments"
          : "mail.bccPartners";
    return this.config.get<string[]>(key) ?? [];
  }

  private emailContext(): EmailBuildContext {
    return {
      loginUrl:
        this.config.get<string>("franchiseeLoginUrl") ??
        "http://localhost:3000/login",
      ciLoginUrl:
        this.config.get<string>("courseInstructorLoginUrl") ??
        "http://localhost:3000/ci/login",
    };
  }

  private async resolveEmailAddress(
    recipient: EmailRecipientRef,
  ): Promise<string | null> {
    if ("to" in recipient) {
      const to = recipient.to?.trim();
      return to ? to : null;
    }
    if ("courseInstructorId" in recipient) {
      const instructor = await this.courseInstructors.findById(
        recipient.courseInstructorId,
      );
      const email = instructor?.email?.trim();
      return email ? email : null;
    }
    const franchisee = await this.franchisees.findById(recipient.franchiseeId);
    const raw = franchisee?.get({ plain: true }) as
      | { email?: string | null }
      | undefined;
    const email = raw?.email?.trim();
    return email ? email : null;
  }
}
