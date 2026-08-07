import { NotificationRecipientType } from "@shared/enums/domain.enums";
import {
  AgreementDraftReadyEvent,
  AgreementLifecycleEvent,
  AgreementSignedEvent,
  CertificateIssuedEvent,
  CiTrainingSessionAssignedEvent,
  CourseInstructorCredentialsIssuedEvent,
  FranchiseActivatedEvent,
  FranchiseApplicationSubmittedEvent,
  FranchiseApprovedEvent,
  FranchiseeCredentialsIssuedEvent,
  FranchiseRejectedEvent,
  FulfillmentShipmentCreatedEvent,
  InventoryManagementOrderBackorderedEvent,
  InventoryManagementStockBelowReorderPointDetectedEvent,
  OrderCancelledEvent,
  OrderCreatedFreeEvent,
  OrderPaidEvent,
  OrderShippedEvent,
  OutboxEventExhaustedEvent,
  PaymentCapturedEvent,
  ProcurementReplenishmentDraftCreatedEvent,
  ReceivablesAgreementHoldAppliedEvent,
  ReceivablesAgreementHoldClearedEvent,
  ReceivablesInstallmentOverdueEvent,
  ReceivablesInstallmentReminderRequestedEvent,
  ReceivablesItemSettledEvent,
} from "@shared/events/domain-events.classes";
import { NotificationType } from "./notification-types";

export interface NotificationAction {
  label: string;
  href: string;
}

/** In-app notification fields, exactly as persisted on the notifications row. */
export interface InAppNotificationContent {
  title: string;
  body: string;
  /** Merged into the row metadata as `metadata.action` (recipient-aware href). */
  action?: NotificationAction;
  metadata?: Record<string, unknown>;
}

/** In-app audience: the admin fanout query stays behind NotificationService. */
export type InAppTarget =
  | { audience: "all-admins" }
  | {
      audience: "user";
      recipientType: NotificationRecipientType;
      recipientId: number;
    };

/**
 * Email recipient: either a literal address carried by the event, or a
 * franchisee id the dispatcher resolves to an address (repository lookup).
 */
export type EmailRecipientRef = { to: string } | { franchiseeId: number };

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export interface EmailMessage {
  recipient: EmailRecipientRef;
  subject: string;
  html: string;
  attachments?: EmailAttachment[];
}

/** Portal URLs supplied by the dispatcher (config-owned, keeps builders pure). */
export interface EmailBuildContext {
  loginUrl: string;
  ciLoginUrl: string;
}

/**
 * One catalog entry per notification type: which channels fire, who receives
 * the in-app row, and the exact content per channel. `build` produces the
 * in-app fields (recipient-aware where the action href differs per portal),
 * `buildEmail` the outbound mails. Entries without a channel omit the builder.
 */
export interface NotificationCatalogEntry<P = any> {
  channels: { inApp: boolean; email: boolean };
  recipients?: (payload: P) => InAppTarget[];
  build?: (
    payload: P,
    recipientType?: NotificationRecipientType,
  ) => InAppNotificationContent;
  buildEmail?: (payload: P, ctx: EmailBuildContext) => EmailMessage[];
}

const franchisee = (recipientId: number): InAppTarget => ({
  audience: "user",
  recipientType: NotificationRecipientType.franchisee,
  recipientId,
});

const courseInstructor = (recipientId: number): InAppTarget => ({
  audience: "user",
  recipientType: NotificationRecipientType.courseInstructor,
  recipientId,
});

const ALL_ADMINS: InAppTarget[] = [{ audience: "all-admins" }];

/**
 * The single communications catalog: type → channels, recipients and content.
 * Copy is preserved from the pre-consolidation listeners/content builder;
 * FRANCHISE_ACTIVATED additionally gained an in-app row, and
 * AGREEMENT_FULLY_SIGNED / TRAINING_SESSION_ASSIGNED are new types.
 */
export const NOTIFICATION_CATALOG: Record<
  NotificationType,
  NotificationCatalogEntry
> = {
  [NotificationType.FRANCHISE_APPROVED]: {
    channels: { inApp: true, email: false },
    recipients: () => ALL_ADMINS,
    build: (event: FranchiseApprovedEvent) => ({
      title: "Franchise approved",
      body: `Franchise ${event.franchiseId} was approved`,
      action: {
        label: "View franchises",
        href: "/admin/franchise?tab=applications",
      },
    }),
  },

  [NotificationType.AGREEMENT_PENDING_SIGNATURE]: {
    channels: { inApp: true, email: false },
    recipients: (event: AgreementDraftReadyEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: AgreementDraftReadyEvent) => ({
      title: "Agreement ready for signature",
      body: `Please review and sign your agreement for ${event.franchiseId}. Payment will be available after signing.`,
      action: { label: "Open agreement", href: "/franchisee/agreement" },
      metadata:
        event.agreementId != null
          ? { agreementId: event.agreementId, franchiseId: event.franchiseId }
          : { franchiseId: event.franchiseId },
    }),
  },

  [NotificationType.PAYMENT_RECEIVED]: {
    channels: { inApp: true, email: false },
    recipients: (event: PaymentCapturedEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: PaymentCapturedEvent) => ({
      title: "Payment received",
      body: `Your ${event.paymentType} payment was recorded`,
      action: { label: "View payments", href: "/franchisee/franchise" },
      metadata: { paymentId: event.paymentId, paymentType: event.paymentType },
    }),
  },

  [NotificationType.RECEIVABLE_ITEM_PAID]: {
    channels: { inApp: true, email: false },
    recipients: (event: ReceivablesItemSettledEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: ReceivablesItemSettledEvent) => ({
      title: "Installment payment recorded",
      body:
        event.kind === "down-payment"
          ? "Your down payment was recorded successfully."
          : `Your installment ${event.sequenceNumber ?? ""} payment was recorded successfully.`.trim(),
      action: { label: "View agreement", href: "/franchisee/franchise" },
      metadata: {
        agreementId: event.agreementId,
        planId: event.planId,
        receivableItemId: event.receivableItemId,
        paymentId: event.paymentId,
      },
    }),
  },

  [NotificationType.RECEIVABLE_REMINDER]: {
    channels: { inApp: true, email: false },
    recipients: (event: ReceivablesInstallmentReminderRequestedEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: ReceivablesInstallmentReminderRequestedEvent) => ({
      title:
        event.reminderType === "due-today"
          ? "Installment due today"
          : "Installment overdue",
      body:
        event.reminderType === "due-today"
          ? `${event.label} is due today.`
          : `${event.label} is overdue. Please complete the payment to avoid agreement hold.`,
      action: { label: "View agreement", href: "/franchisee/franchise" },
      metadata: {
        agreementId: event.agreementId,
        planId: event.planId,
        receivableItemId: event.receivableItemId,
        dueAt: event.dueAt,
        reminderType: event.reminderType,
      },
    }),
  },

  [NotificationType.AGREEMENT_HOLD_APPLIED]: {
    channels: { inApp: true, email: false },
    recipients: (event: ReceivablesAgreementHoldAppliedEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: ReceivablesAgreementHoldAppliedEvent) => ({
      title: "Agreement access restricted",
      body: event.holdReason,
      action: { label: "View agreement", href: "/franchisee/franchise" },
      metadata: {
        agreementId: event.agreementId,
        planId: event.planId,
        receivableItemId: event.receivableItemId,
        appliedAt: event.appliedAt,
      },
    }),
  },

  [NotificationType.AGREEMENT_HOLD_CLEARED]: {
    channels: { inApp: true, email: false },
    recipients: (event: ReceivablesAgreementHoldClearedEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: ReceivablesAgreementHoldClearedEvent) => ({
      title: "Agreement access restored",
      body: "Your receivable compliance issue is cleared and operational access has been restored.",
      action: { label: "View agreement", href: "/franchisee/franchise" },
      metadata: {
        agreementId: event.agreementId,
        planId: event.planId,
        clearedAt: event.clearedAt,
      },
    }),
  },

  /** Legacy type — no active producer; content kept for historical rows. */
  [NotificationType.ORDER_PLACED]: {
    channels: { inApp: true, email: false },
    recipients: (payload: { franchiseeId?: number | null }) =>
      payload?.franchiseeId != null ? [franchisee(payload.franchiseeId)] : [],
    build: (payload: { orderId?: number | null }) => ({
      title: "Order created",
      body: payload?.orderId
        ? `Order #${payload.orderId} is being processed.`
        : "Your order is being processed.",
      action: { label: "View orders", href: "/franchisee/orders" },
    }),
  },

  [NotificationType.ORDER_CREATED]: {
    channels: { inApp: true, email: false },
    recipients: (event: OrderCreatedFreeEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: OrderCreatedFreeEvent) => ({
      title: "Order created",
      body: `Order #${event.orderId}`,
      action: { label: "View orders", href: "/franchisee/orders" },
    }),
  },

  [NotificationType.ORDER_SHIPPED]: {
    channels: { inApp: true, email: false },
    recipients: (event: OrderShippedEvent) => [franchisee(event.franchiseeId)],
    build: (event: OrderShippedEvent, recipientType) => ({
      title: "Order shipped",
      body: `Order #${event.orderId} - DC: ${event.dcPdfPath}`,
      action:
        recipientType === NotificationRecipientType.franchisee
          ? { label: "View order", href: "/franchisee/orders" }
          : { label: "View order", href: "/admin/operations?tab=orders" },
      metadata: { orderId: event.orderId, dcPdfPath: event.dcPdfPath },
    }),
  },

  [NotificationType.ORDER_CANCELLED]: {
    channels: { inApp: true, email: false },
    recipients: (event: OrderCancelledEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: OrderCancelledEvent) => ({
      title: "Order cancelled",
      body: `Order #${event.orderId} was cancelled`,
      action: { label: "View orders", href: "/franchisee/orders" },
    }),
  },

  [NotificationType.ORDER_BACKORDERED]: {
    channels: { inApp: true, email: false },
    recipients: (event: InventoryManagementOrderBackorderedEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: InventoryManagementOrderBackorderedEvent, recipientType) => ({
      title: "Order backordered",
      body: `Order #${event.orderId} is waiting for stock before shipment.`,
      action:
        recipientType === NotificationRecipientType.franchisee
          ? { label: "View order", href: "/franchisee/orders" }
          : { label: "View order", href: "/admin/operations?tab=orders" },
      metadata: { orderId: event.orderId, franchiseId: event.franchiseId },
    }),
  },

  [NotificationType.LOW_STOCK]: {
    channels: { inApp: true, email: false },
    recipients: () => ALL_ADMINS,
    build: (event: InventoryManagementStockBelowReorderPointDetectedEvent) => ({
      title: "Low stock detected",
      body: `${event.itemName} at ${event.locationCode} has only ${event.availableQty} available against reorder point ${event.reorderPoint}.`,
      action: { label: "View inventory", href: "/admin/inventory" },
      metadata: {
        inventoryItemId: event.inventoryItemId,
        itemName: event.itemName,
        locationCode: event.locationCode,
        availableQty: event.availableQty,
        reorderPoint: event.reorderPoint,
      },
    }),
  },

  [NotificationType.REPLENISHMENT_DRAFT_CREATED]: {
    channels: { inApp: true, email: false },
    recipients: () => ALL_ADMINS,
    build: (event: ProcurementReplenishmentDraftCreatedEvent) => ({
      title: "Draft purchase order created",
      body: `Draft purchase order #${event.purchaseOrderId} is ready for supplier ${event.supplierName}.`,
      action: {
        label: "View procurement",
        href: "/admin/operations?tab=procurement",
      },
      metadata: {
        purchaseOrderId: event.purchaseOrderId,
        supplierId: event.supplierId,
      },
    }),
  },

  /** In-app to admins; credential email to the CI (was two listeners, one fact). */
  [NotificationType.CI_CREDENTIALS_ISSUED]: {
    channels: { inApp: true, email: true },
    recipients: () => ALL_ADMINS,
    build: (event: CourseInstructorCredentialsIssuedEvent) => ({
      title: "Course instructor credentials issued",
      body: `Credentials issued to CI ${event.instructorCode} (${event.email ?? "no email"})`,
      action: {
        label: "View instructors",
        href: "/admin/course-instructors",
      },
      metadata: {
        instructorId: event.instructorId,
        instructorCode: event.instructorCode,
      },
    }),
    buildEmail: (event: CourseInstructorCredentialsIssuedEvent, ctx) => {
      const to = event.email?.trim();
      if (!to) return [];
      const year = new Date().getFullYear();
      const html = `
<p>Dear Course Instructor,</p>
<p>Your CI portal access has been enabled.</p>
<p><strong>Instructor code:</strong> ${event.instructorCode}<br/>
<strong>Email:</strong> ${to}<br/>
<strong>Password:</strong> ${event.plainPassword}</p>
<p><a href="${ctx.ciLoginUrl}">Log in to the CI portal</a></p>
<p>Please keep these credentials safe. If you lose them, contact your administrator to have new credentials issued.</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { to },
          subject: "Your Ideal Play Abacus CI portal credentials",
          html,
        },
      ];
    },
  },

  [NotificationType.CI_AGREEMENT_ISSUED]: {
    channels: { inApp: true, email: false },
    recipients: () => ALL_ADMINS,
    build: (event: AgreementLifecycleEvent) => ({
      title: "CI agreement pending signature",
      body: `Agreement #${event.agreementId} issued to CI #${event.courseInstructorId} — awaiting CI signature`,
      action: {
        label: "View agreements",
        href: "/admin/franchise?tab=agreements",
      },
      metadata: {
        agreementId: event.agreementId,
        instructorId: event.courseInstructorId,
        franchiseId: event.franchiseId,
      },
    }),
  },

  /** FRANCHISE/PROGRAM expiry: recipient-aware copy, franchisee + admins. */
  [NotificationType.AGREEMENT_EXPIRED]: {
    channels: { inApp: true, email: false },
    recipients: (event: AgreementLifecycleEvent) => [
      franchisee(event.franchiseeId),
      ...ALL_ADMINS,
    ],
    build: (event: AgreementLifecycleEvent, recipientType) => {
      const metadata = {
        agreementId: event.agreementId,
        franchiseId: event.franchiseId,
        ...(event.programId != null ? { programId: event.programId } : {}),
      };
      if (recipientType === NotificationRecipientType.franchisee) {
        return {
          title: "Agreement expired",
          body: "Your franchise agreement has expired. Renew to restore operational access.",
          action: { label: "View agreement", href: "/franchisee/agreement" },
          metadata,
        };
      }
      return {
        title: "Agreement expired",
        body:
          event.agreementId && event.franchiseId
            ? `Agreement #${event.agreementId} for franchise ${event.franchiseId} has expired.`
            : "A franchise agreement has expired.",
        action: {
          label: "View agreements",
          href: "/admin/franchise?tab=agreements",
        },
        metadata,
      };
    },
  },

  [NotificationType.CI_AGREEMENT_EXPIRED]: {
    channels: { inApp: true, email: false },
    recipients: () => ALL_ADMINS,
    build: (event: AgreementLifecycleEvent) => ({
      title: "CI agreement expired",
      body:
        event.agreementId && event.courseInstructorId
          ? `CI agreement #${event.agreementId} for instructor #${event.courseInstructorId} has expired.`
          : "A course instructor agreement has expired.",
      action: { label: "View CI agreements", href: "/admin/ci-agreements" },
      metadata: {
        ciAgreementId: event.agreementId,
        courseInstructorId: event.courseInstructorId,
        franchiseId: event.franchiseId,
      },
    }),
  },

  [NotificationType.SHIPMENT_CREATED]: {
    channels: { inApp: true, email: false },
    recipients: (event: FulfillmentShipmentCreatedEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: FulfillmentShipmentCreatedEvent, recipientType) => ({
      title: "Shipment created",
      body: `Shipment #${event.shipmentId} was created for order #${event.orderId}.`,
      action:
        recipientType === NotificationRecipientType.franchisee
          ? { label: "View orders", href: "/franchisee/orders" }
          : { label: "View shipping", href: "/admin/shipping" },
      metadata: {
        shipmentId: event.shipmentId,
        orderId: event.orderId,
        franchiseId: event.franchiseId,
      },
    }),
  },

  [NotificationType.ORDER_PAID]: {
    channels: { inApp: true, email: false },
    recipients: (event: OrderPaidEvent) => [franchisee(event.franchiseeId)],
    build: (event: OrderPaidEvent) => ({
      title: "Order paid",
      body: `Order #${event.orderId} is being processed`,
      action: { label: "View orders", href: "/franchisee/orders" },
      metadata: { orderId: event.orderId },
    }),
  },

  [NotificationType.OUTBOX_EVENT_EXHAUSTED]: {
    channels: { inApp: true, email: false },
    recipients: () => ALL_ADMINS,
    build: (event: OutboxEventExhaustedEvent) => ({
      title: "Event delivery failed permanently",
      body: `Event ${event.eventName} for aggregate ${event.aggregateId} could not be delivered after repeated retries: ${event.failureReason}`,
      action: { label: "Open dashboard", href: "/admin/dashboard" },
      metadata: {
        outboxEventId: event.outboxEventId,
        eventName: event.eventName,
        aggregateId: event.aggregateId,
        failureReason: event.failureReason,
      },
    }),
  },

  [NotificationType.FRANCHISE_APPLICATION_SUBMITTED]: {
    channels: { inApp: false, email: true },
    buildEmail: (event: FranchiseApplicationSubmittedEvent) => {
      const to = event.franchiseeEmail?.trim();
      if (!to) return [];
      const year = new Date().getFullYear();
      const html = `
<p>Dear ${event.franchiseeName},</p>
<p>Thank you for applying. Your franchise application has been received.</p>
<p>Our team will review your application and contact you about the next step.</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { to },
          subject: "Your Ideal Play Abacus franchise application",
          html,
        },
      ];
    },
  },

  [NotificationType.FRANCHISEE_CREDENTIALS_ISSUED]: {
    channels: { inApp: false, email: true },
    buildEmail: (event: FranchiseeCredentialsIssuedEvent, ctx) => {
      const to = event.franchiseeEmail?.trim();
      if (!to) return [];
      const year = new Date().getFullYear();
      const html = `
<p>Dear ${event.franchiseeName},</p>
<p>Your agreement is ready and your franchisee portal access has been enabled.</p>
<p><strong>Email:</strong> ${to}<br/>
<strong>Password:</strong> ${event.plainPassword}</p>
<p><a href="${ctx.loginUrl}">Log in to the franchisee portal</a></p>
<p>Please review and sign your agreement first. Payment will be available after signing.</p>
<p>Please keep these credentials safe. If you lose them, contact your administrator to have new credentials issued.</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { to },
          subject: "Your Ideal Play Abacus franchise portal credentials",
          html,
        },
      ];
    },
  },

  [NotificationType.FRANCHISE_REJECTED]: {
    channels: { inApp: false, email: true },
    buildEmail: (event: FranchiseRejectedEvent) => {
      const to = event.franchiseeEmail?.trim();
      if (!to) return [];
      const html = `
<p>Dear ${event.franchiseeName},</p>
<p>Your franchise application was not approved at this time.</p>
<p><strong>Reason:</strong> ${event.rejectionReason}</p>
<p>If you have questions, please contact support.</p>
    `.trim();
      return [
        { recipient: { to }, subject: "Franchise application update", html },
      ];
    },
  },

  /** Welcome email as before; the in-app row is new with the consolidation. */
  [NotificationType.FRANCHISE_ACTIVATED]: {
    channels: { inApp: true, email: true },
    recipients: (event: FranchiseActivatedEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: FranchiseActivatedEvent) => ({
      title: "Franchise activated",
      body: `Congratulations! Your franchise ${event.franchiseName} is now active.`,
      action: { label: "View franchise", href: "/franchisee/franchise" },
      metadata: { franchiseId: event.franchiseId },
    }),
    buildEmail: (event: FranchiseActivatedEvent, ctx) => {
      const to = event.franchiseeEmail?.trim();
      if (!to) return [];
      const html = `
<p>Dear ${event.franchiseeName},</p>
<p>Congratulations! Your franchise <strong>${event.franchiseName}</strong> is now active.</p>
<p><a href="${ctx.loginUrl}">Open the franchisee portal</a></p>
    `.trim();
      return [
        {
          recipient: { to },
          subject: "Welcome - your franchise is active",
          html,
        },
      ];
    },
  },

  /** Overdue email (the in-app counterpart is RECEIVABLE_REMINDER). */
  [NotificationType.INSTALLMENT_OVERDUE]: {
    channels: { inApp: false, email: true },
    buildEmail: (event: ReceivablesInstallmentOverdueEvent, ctx) => {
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
<p><a href="${ctx.loginUrl}">Open the franchisee portal</a></p>
    `.trim();
      return [
        {
          recipient: { franchiseeId: event.franchiseeId },
          subject: "Installment overdue",
          html,
        },
      ];
    },
  },

  /** One email per progression to student + franchisee with every issued cert attached. */
  [NotificationType.CERTIFICATE_ISSUED]: {
    channels: { inApp: false, email: true },
    buildEmail: (event: CertificateIssuedEvent) => {
      const year = new Date().getFullYear();
      const count = event.certificates.length;
      const subject =
        count > 1
          ? `${count} Certificates Issued - ${event.studentName}`
          : `Certificate Issued - ${event.studentName}`;
      const attachments = event.certificates
        .map((c): EmailAttachment | null =>
          c.pdfBuffer
            ? {
                filename: `certificate-${c.certificateId}.pdf`,
                content: c.pdfBuffer,
                contentType: "application/pdf",
              }
            : null,
        )
        .filter((a): a is EmailAttachment => a !== null);

      const body = (recipientLabel: string) =>
        `
<p>Dear ${recipientLabel},</p>
<p>${count > 1 ? `${count} certificates` : "The certificate"} for <strong>${event.studentName}</strong> ${count > 1 ? "have" : "has"} been issued on ${event.issueDate}.</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();

      const messages: EmailMessage[] = [];
      if (event.studentEmail) {
        messages.push({
          recipient: { to: event.studentEmail },
          subject,
          html: body(event.studentName),
          attachments: attachments.length ? attachments : undefined,
        });
      }
      messages.push({
        recipient: { franchiseeId: event.franchiseeId },
        subject,
        html: body("Franchisee"),
        attachments: attachments.length ? attachments : undefined,
      });
      return messages;
    },
  },

  [NotificationType.AGREEMENT_FULLY_SIGNED]: {
    channels: { inApp: true, email: false },
    recipients: () => ALL_ADMINS,
    build: (event: AgreementSignedEvent) => ({
      title: "Agreement fully signed",
      body: `Agreement #${event.agreementId} has been signed by all parties.`,
      action: {
        label: "View agreements",
        href: "/admin/franchise?tab=agreements",
      },
      metadata: {
        agreementId: event.agreementId,
        kind: event.kind,
        franchiseId: event.franchiseId,
        ...(event.programId != null ? { programId: event.programId } : {}),
        ...(event.courseInstructorId != null
          ? { courseInstructorId: event.courseInstructorId }
          : {}),
      },
    }),
  },

  [NotificationType.TRAINING_SESSION_ASSIGNED]: {
    channels: { inApp: true, email: false },
    recipients: (event: CiTrainingSessionAssignedEvent) => [
      courseInstructor(event.instructorId),
    ],
    build: (event: CiTrainingSessionAssignedEvent) => ({
      title: "Training session assigned",
      body: `You've been assigned to a training session on ${event.sessionDate}.`,
      metadata: {
        trainingId: event.trainingId,
        trainingLevelId: event.trainingLevelId,
        sessionId: event.sessionId,
        sessionDate: event.sessionDate,
        region: event.region,
      },
    }),
  },
};
