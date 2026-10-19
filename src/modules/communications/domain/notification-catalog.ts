import {
  NotificationRecipientType,
  PaymentPayerType,
} from "@shared/enums/domain.enums";
import {
  AgreementDraftReadyEvent,
  AgreementExpiringSoonEvent,
  AgreementLifecycleEvent,
  AgreementSignedEvent,
  CertificateIssuedEvent,
  CertificateRequestedEvent,
  CiTrainingSessionAssignedEvent,
  CourseInstructorCredentialsIssuedEvent,
  CourseInstructorFranchiseLinkEvent,
  CourseInstructorOwnershipTransferredEvent,
  FranchiseActivatedEvent,
  FranchiseApplicationSubmittedEvent,
  FranchiseApprovedEvent,
  FranchiseeCredentialsIssuedEvent,
  FranchiseRejectedEvent,
  FulfillmentShipmentCreatedEvent,
  IdCardRequestedEvent,
  InventoryManagementOrderBackorderedEvent,
  InventoryManagementStockBelowReorderPointDetectedEvent,
  OrderCancelledEvent,
  OrderCreatedFreeEvent,
  OrderPaidEvent,
  OrderPlacedEvent,
  OrderPlacedLine,
  OrderShippedEvent,
  OutboxEventExhaustedEvent,
  PaymentCapturedEvent,
  ProcurementReplenishmentDraftCreatedEvent,
  ReceivablesAgreementHoldAppliedEvent,
  ReceivablesAgreementHoldClearedEvent,
  ReceivablesInstallmentOverdueEvent,
  ReceivablesInstallmentReminderRequestedEvent,
  ReceivablesItemSettledEvent,
  StudentLifecycleDigestRow,
  StudentLifecycleExpiringSoonEvent,
  StudentLifecycleInvalidatedEvent,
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
 * Email recipient: a literal address carried by the event, or an id the
 * dispatcher resolves to an address (franchisee via repository, course
 * instructor via the COURSE_INSTRUCTOR_READER port).
 */
export type EmailRecipientRef =
  | { to: string }
  | { franchiseeId: number }
  | { courseInstructorId: number };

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
 * Which internal team inbox is BCC'd on this entry's emails. The dispatcher
 * maps the category to a config-owned address list (mail.bccPartners /
 * bccCertificates / bccPayments); an entry without a category falls back to
 * the partners list, preserving the old catch-all-archive behavior.
 */
export type EmailCategory = "partners" | "certificates" | "payments";

/**
 * One catalog entry per notification type: which channels fire, who receives
 * the in-app row, and the exact content per channel. `build` produces the
 * in-app fields (recipient-aware where the action href differs per portal),
 * `buildEmail` the outbound mails. Entries without a channel omit the builder.
 */
export interface NotificationCatalogEntry<P = any> {
  channels: { inApp: boolean; email: boolean };
  emailCategory?: EmailCategory;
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

const IST_DATE = {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
} as const;

/**
 * `'2026-09-30T00:00:00Z' | Date` → `'30 Sep 2026'`.
 *
 * Accepts BOTH because outbox payloads change shape between delivery paths:
 * `OutboxPublisherService` dispatches the caller's original object inline, while
 * `OutboxRelayService` re-emits the JSONB copy on retry, where a Date has
 * rehydrated as a string. Calling a Date method directly on a payload field
 * therefore works inline and throws on every redelivery — and because
 * `buildEmail` runs OUTSIDE the dispatcher's per-message try/catch, that throw
 * escapes to `safeDispatch`, gets logged, and the mail is silently lost.
 */
const formatDate = (value: string | Date): string =>
  new Date(value).toLocaleDateString("en-IN", IST_DATE);

/** A date-only `YYYY-MM-DD` string → `'30 Sep 2026'`, anchored in UTC. */
const formatDateOnly = (value: string): string =>
  new Date(`${value.slice(0, 10)}T00:00:00.000Z`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** `'today'` / `'tomorrow'` / `'in 30 days'` — never `'in 0 days'`. */
const horizon = (days: number): string =>
  days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;

interface AgreementScope {
  franchiseName?: string | null;
  programName?: string | null;
  franchiseId?: string | null;
  programId?: number | null;
}

const join = (franchise: string, program: string): string =>
  franchise && program ? `${franchise} — ${program}` : franchise || program;

/**
 * What an agreement covers, for ADMIN copy: `"Alpha Centre — Junior Abacus"`.
 * Never degrades to raw ids — franchiseId is a UUID and programId an integer,
 * both unreadable in a message (ids stay in metadata; the action href carries
 * admins to the record).
 */
const scopeLabel = (event: AgreementScope): string => {
  const franchise = event.franchiseName?.trim() || "";
  const program = event.programName?.trim() || "";
  return join(franchise, program);
};

/** "A franchise agreement" / "A program agreement" / "A CI agreement". */
const agreementKindLabel = (kind: string): string =>
  kind === "CI"
    ? "A CI agreement"
    : kind === "PROGRAM"
      ? "A program agreement"
      : "A franchise agreement";

/**
 * The same scope for CUSTOMER-facing copy (franchisee / instructor email and
 * in-app). Never falls back to a UUID or a `#id` — that is exactly the leak this
 * exists to prevent — so an unresolved name degrades to neutral wording instead.
 */
const customerScopeLabel = (event: AgreementScope): string => {
  const franchise = event.franchiseName?.trim() ?? "";
  const program = event.programName?.trim() ?? "";
  return join(franchise, program) || "your franchise";
};

/** `'6 students'` / `'1 student'`. */
const plural = (count: number, noun: string): string =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;

/** `12345.5` → `₹12,345.50` (en-IN digit grouping). */
const inr = (amount: number): string =>
  `₹${Number(amount ?? 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const TD = "padding:6px 10px;border:1px solid #d9d9d9;";

/** Bordered order-lines table; price cells show a dash when a line is unpriced. */
const orderLinesTable = (items: OrderPlacedLine[]): string => {
  const rows = items
    .map(
      (i) =>
        `<tr><td style="${TD}">${i.name}</td>` +
        `<td style="${TD}text-align:center;">${i.quantity}</td>` +
        `<td style="${TD}text-align:right;">${i.unitPrice != null ? inr(i.unitPrice) : "&ndash;"}</td>` +
        `<td style="${TD}text-align:right;">${i.totalPrice != null ? inr(i.totalPrice) : "&ndash;"}</td></tr>`,
    )
    .join("");
  return (
    `<table style="border-collapse:collapse;">` +
    `<thead><tr><th style="${TD}text-align:left;">Item</th><th style="${TD}">Qty</th>` +
    `<th style="${TD}text-align:right;">Unit Price</th><th style="${TD}text-align:right;">Amount</th></tr></thead>` +
    `<tbody>${rows}</tbody></table>`
  );
};

/** Customer-facing label for an OrderType value (only real order types reach here). */
const orderTypeLabel = (orderType: string): string =>
  orderType === "CI_TRAINING"
    ? "Course instructor training materials"
    : orderType === "FRANCHISE_KIT"
      ? "Franchise kit items"
      : orderType === "STUDENT_CUSTOM_ORDER"
        ? "Student materials (re-order)"
        : "Student level materials";

/** Customer-facing label for a PaymentType value (lowercase; wrap in titleCase for subjects). */
const paymentTypeLabel = (type: string): string =>
  type === "FRANCHISE_FEE"
    ? "franchise fee"
    : type === "PROGRAM_FEE"
      ? "program fee"
      : type === "RENEWAL_FEE"
        ? "renewal fee"
        : type === "CI_TRAINING_FEE"
          ? "training fee"
          : type === "SUBSCRIPTION"
            ? "subscription"
            : type === "ORDER_PAYMENT"
              ? "order"
              : "account";

/** `'franchise fee'` → `'Franchise fee'`. */
const titleCase = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** `"UPI (name@bank)"` / `"Card"` / `"Net Banking (HDFC)"` / `"Wallet (paytm)"` / `"Online"`. */
const paymentMethodLabel = (event: {
  method?: string | null;
  bank?: string | null;
  wallet?: string | null;
  vpa?: string | null;
}): string => {
  const method = event.method?.toLowerCase() ?? "";
  if (method === "upi") return event.vpa ? `UPI (${event.vpa})` : "UPI";
  if (method === "card") return "Card";
  if (method === "netbanking")
    return event.bank ? `Net Banking (${event.bank})` : "Net Banking";
  if (method === "wallet")
    return event.wallet ? `Wallet (${event.wallet})` : "Wallet";
  return method || "Online";
};

/** `<ul>` of `Name (Roll) — Level — due 22 Jun 2026 (in 7 days)`. */
const studentDeadlineList = (rows: StudentLifecycleDigestRow[]): string =>
  `<ul>${rows
    .map((s) => {
      const when =
        s.daysRemaining < 0
          ? " (overdue)"
          : s.daysRemaining === 0
            ? " (due today)"
            : ` (${horizon(s.daysRemaining)})`;
      return `<li><strong>${s.name}</strong> (${s.rollNo}) — ${s.levelName} — due ${formatDateOnly(s.deadline)}${when}</li>`;
    })
    .join("")}</ul>`;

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
    channels: { inApp: true, email: true },
    emailCategory: "payments",
    recipients: (event: PaymentCapturedEvent) =>
      event.payerType === PaymentPayerType.COURSE_INSTRUCTOR
        ? event.courseInstructorId != null
          ? [courseInstructor(event.courseInstructorId)]
          : []
        : event.franchiseeId != null
          ? [franchisee(event.franchiseeId)]
          : [],
    build: (event: PaymentCapturedEvent, recipientType) => ({
      title: "Payment received",
      body: `Your ${paymentTypeLabel(event.paymentType)} payment of ${inr(Number(event.amount ?? 0))} was received.`,
      ...(recipientType === NotificationRecipientType.franchisee
        ? { action: { label: "View payments", href: "/franchisee/franchise" } }
        : {}),
      metadata: { paymentId: event.paymentId, paymentType: event.paymentType },
    }),
    buildEmail: (event: PaymentCapturedEvent, ctx) => {
      const isCi = event.payerType === PaymentPayerType.COURSE_INSTRUCTOR;
      const recipient: EmailRecipientRef | null = isCi
        ? event.courseInstructorId != null
          ? { courseInstructorId: event.courseInstructorId }
          : null
        : event.franchiseeId != null
          ? { franchiseeId: event.franchiseeId }
          : null;
      if (!recipient) return [];
      const year = new Date().getFullYear();
      const label = paymentTypeLabel(event.paymentType);
      const txnRow = event.razorpayPaymentId
        ? `<strong>Transaction ID:</strong> ${event.razorpayPaymentId}<br/>`
        : "";
      const html = `
<p>Dear ${isCi ? "Instructor" : "Partner"},</p>
<p>We confirm receipt of your ${label} payment. The details are below.</p>
<p><strong>Amount Paid:</strong> ${inr(Number(event.amount ?? 0))}<br/>
<strong>Payment Date:</strong> ${event.paidAt ? formatDate(event.paidAt) : "-"}<br/>
<strong>Payment Method:</strong> ${paymentMethodLabel(event)}<br/>
${txnRow}<strong>Payment For:</strong> ${titleCase(label)}</p>
<p>Please retain this email for your records.</p>
<p><a href="${isCi ? ctx.ciLoginUrl : ctx.loginUrl}">Log in to your portal</a></p>
<p>Regards,<br/>Team Ideal Play Abacus</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient,
          subject: `Payment Received - ${titleCase(label)}`,
          html,
        },
      ];
    },
  },

  [NotificationType.RECEIVABLE_ITEM_PAID]: {
    channels: { inApp: true, email: true },
    emailCategory: "payments",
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
    buildEmail: (event: ReceivablesItemSettledEvent, ctx) => {
      if (event.franchiseeId == null) return [];
      const year = new Date().getFullYear();
      const what =
        event.label?.trim() ||
        (event.kind === "down-payment"
          ? "Down payment"
          : event.kind === "renewal-fee"
            ? "Renewal fee"
            : event.sequenceNumber != null
              ? `Installment ${event.sequenceNumber}`
              : "Installment");
      const amountRow =
        Number(event.amount ?? 0) > 0
          ? `<strong>Amount Paid:</strong> ${inr(Number(event.amount))}<br/>`
          : "";
      const html = `
<p>Dear Partner,</p>
<p>We confirm that your payment towards <strong>${what}</strong> has been recorded. The details are below.</p>
<p>${amountRow}<strong>Payment Date:</strong> ${formatDate(event.settledAt)}<br/>
<strong>Payment For:</strong> ${what}</p>
<p>Please retain this email for your records. Your payment schedule is available on your <a href="${ctx.loginUrl}">partner portal</a>.</p>
<p>Regards,<br/>Team Ideal Play Abacus</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { franchiseeId: event.franchiseeId },
          subject: `Payment Received - ${what}`,
          html,
        },
      ];
    },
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
    channels: { inApp: true, email: true },
    emailCategory: "certificates",
    recipients: (event: OrderPlacedEvent) => [
      franchisee(event.franchiseeId),
      ...ALL_ADMINS,
    ],
    build: (event: OrderPlacedEvent, recipientType) =>
      recipientType === NotificationRecipientType.franchisee
        ? {
            title: "Order placed",
            body: `Your order ${event.referenceId} has been received and is being processed.`,
            action: { label: "View orders", href: "/franchisee/orders" },
            metadata: {
              orderId: event.orderId,
              referenceId: event.referenceId,
            },
          }
        : {
            title: "New order placed",
            body: `${event.referenceId} from ${event.franchiseName || "a franchise"} — ${inr(event.totalAmount)}${
              event.paymentStatus === "PENDING" ? " (payment pending)" : ""
            }.`,
            action: {
              label: "View orders",
              href: "/admin/operations?tab=orders",
            },
            metadata: {
              orderId: event.orderId,
              referenceId: event.referenceId,
              franchiseId: event.franchiseId,
            },
          },
    buildEmail: (event: OrderPlacedEvent, ctx) => {
      const year = new Date().getFullYear();
      const paymentLine =
        event.paymentStatus === "PAID"
          ? "Paid"
          : event.paymentStatus === "FREE"
            ? "No payment due"
            : "Pending";
      const itemsHtml = event.items?.length
        ? orderLinesTable(event.items)
        : `<p>${orderTypeLabel(event.orderType)} — the full item list is available on your orders page.</p>`;
      const gstRow =
        Number(event.gstAmount ?? 0) > 0
          ? `<br/><strong>GST:</strong> ${inr(event.gstAmount)}`
          : "";
      const html = `
<p>Dear Partner,</p>
<p>Thank you for your order. We have received it and it is being processed. A summary is below.</p>
<p><strong>Order Reference:</strong> ${event.referenceId}<br/>
<strong>Order Date:</strong> ${formatDate(event.placedAt)}<br/>
<strong>Franchise:</strong> ${event.franchiseName || "your franchise"}<br/>
<strong>Payment Status:</strong> ${paymentLine}</p>
${itemsHtml}
<p><strong>Subtotal:</strong> ${inr(event.subtotalAmount)}${gstRow}<br/>
<strong>Total:</strong> ${inr(event.totalAmount)}</p>
<p>You can track the status of this order from your <a href="${ctx.loginUrl}">partner portal</a>.</p>
<p>Regards,<br/>Team Ideal Play Abacus</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { franchiseeId: event.franchiseeId },
          subject: `Order Confirmation - ${event.referenceId}`,
          html,
        },
      ];
    },
  },

  [NotificationType.ORDER_CREATED]: {
    channels: { inApp: true, email: false },
    recipients: (event: OrderCreatedFreeEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: OrderCreatedFreeEvent) => ({
      title: "Order created",
      body: "Your order was created and is being processed.",
      action: { label: "View orders", href: "/franchisee/orders" },
      metadata: { orderId: event.orderId },
    }),
  },

  [NotificationType.ORDER_SHIPPED]: {
    channels: { inApp: true, email: false },
    recipients: (event: OrderShippedEvent) => [franchisee(event.franchiseeId)],
    build: (event: OrderShippedEvent, recipientType) => ({
      title: "Order shipped",
      body: "Your order has been shipped. The delivery challan is available on the order.",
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
      body: "Your order was cancelled.",
      action: { label: "View orders", href: "/franchisee/orders" },
      metadata: { orderId: event.orderId },
    }),
  },

  [NotificationType.ORDER_BACKORDERED]: {
    channels: { inApp: true, email: false },
    recipients: (event: InventoryManagementOrderBackorderedEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: InventoryManagementOrderBackorderedEvent, recipientType) => ({
      title: "Order backordered",
      body:
        recipientType === NotificationRecipientType.franchisee
          ? "Your order is waiting for stock before shipment."
          : "An order is waiting for stock before shipment.",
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
      body: `A draft purchase order is ready for supplier ${event.supplierName}.`,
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
    emailCategory: "partners",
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
      body: `A CI agreement${event.instructorName ? ` for ${event.instructorName}` : ""} was issued — awaiting the instructor's signature.`,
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

  /**
   * Multi-franchise CI: admin attached an additional franchise. In-app only —
   * the CI_AGREEMENT_ISSUED entry above is the actionable "go sign" prompt;
   * this one tells the CI (and admins) what changed.
   */
  [NotificationType.CI_FRANCHISE_ATTACHED]: {
    channels: { inApp: true, email: false },
    recipients: (event: CourseInstructorFranchiseLinkEvent) => [
      courseInstructor(event.instructorId),
      ...ALL_ADMINS,
    ],
    build: (event: CourseInstructorFranchiseLinkEvent, recipientType) => {
      const franchiseName = event.franchiseName ?? "a new franchise";
      const metadata = {
        instructorId: event.instructorId,
        instructorCode: event.instructorCode,
        franchiseId: event.franchiseId,
      };
      if (recipientType === NotificationRecipientType.courseInstructor) {
        return {
          title: "Attached to a new franchise",
          body: `You are now attached to ${franchiseName}. A new agreement for that franchise is awaiting your signature.`,
          action: { label: "View agreements", href: "/ci/agreement" },
          metadata,
        };
      }
      return {
        title: "CI attached to franchise",
        body: `CI ${event.instructorCode} (${event.name}) was attached to ${franchiseName}.`,
        action: {
          label: "View instructors",
          href: "/admin/course-instructors?tab=active",
        },
        metadata,
      };
    },
  },

  /** Multi-franchise CI: handler (owner) changed; old handler fully detached. */
  [NotificationType.CI_OWNERSHIP_TRANSFERRED]: {
    channels: { inApp: true, email: false },
    recipients: (event: CourseInstructorOwnershipTransferredEvent) => [
      courseInstructor(event.instructorId),
      ...ALL_ADMINS,
    ],
    build: (event: CourseInstructorOwnershipTransferredEvent, recipientType) => {
      const toName = event.toFranchiseName ?? "a new franchise";
      const metadata = {
        instructorId: event.instructorId,
        instructorCode: event.instructorCode,
        fromFranchiseId: event.fromFranchiseId,
        toFranchiseId: event.toFranchiseId,
        newHandlerAgreementId: event.newHandlerAgreementId,
      };
      if (recipientType === NotificationRecipientType.courseInstructor) {
        return {
          title: "Your handling franchise changed",
          body: `${toName} now handles you. Your previous franchise's agreement was closed; any unpaid training fees moved to the new agreement.`,
          action: { label: "View agreements", href: "/ci/agreement" },
          metadata,
        };
      }
      return {
        title: "CI ownership transferred",
        body: `CI ${event.instructorCode} (${event.name}) was transferred to ${toName}.`,
        action: {
          label: "View instructors",
          href: "/admin/course-instructors?tab=active",
        },
        metadata,
      };
    },
  },

  /** FRANCHISE/PROGRAM advance warning (T-30 / T-7): franchisee + admins. */
  [NotificationType.AGREEMENT_EXPIRING_SOON]: {
    channels: { inApp: true, email: true },
    emailCategory: "partners",
    recipients: (event: AgreementExpiringSoonEvent) => [
      franchisee(event.franchiseeId),
      ...ALL_ADMINS,
    ],
    build: (event: AgreementExpiringSoonEvent, recipientType) => {
      const metadata = {
        agreementId: event.agreementId,
        franchiseId: event.franchiseId,
        expiresAt: event.expiresAt,
        daysRemaining: event.daysRemaining,
        thresholdDays: event.thresholdDays,
        ...(event.programId != null ? { programId: event.programId } : {}),
      };
      // Copy always renders daysRemaining, never thresholdDays: after a downtime
      // gap a row 12 days out can claim the T-30 rung, and "30 days" would lie.
      const on = formatDate(event.expiresAt);
      if (recipientType === NotificationRecipientType.franchisee) {
        return {
          title: `Agreement expires ${horizon(event.daysRemaining)}`,
          // Renewal is issued by Ideal Play Abacus, not self-service — so this
          // asks them to get in touch rather than implying a button exists.
          body: `Your agreement for ${customerScopeLabel(event)} expires on ${on}. Please contact Ideal Play Abacus to arrange your renewal.`,
          action: { label: "View agreement", href: "/franchisee/agreement" },
          metadata,
        };
      }
      return {
        title: "Agreement expiring soon",
        body: `${scopeLabel(event) ? `The agreement for ${scopeLabel(event)}` : "An agreement"} expires on ${on} (${horizon(event.daysRemaining)}). Issue the renewal now so it is ready the day this one lapses.`,
        action: {
          label: "View agreements",
          href: "/admin/franchise?tab=agreements",
        },
        metadata,
      };
    },
    buildEmail: (event: AgreementExpiringSoonEvent, ctx) => {
      const year = new Date().getFullYear();
      const on = formatDate(event.expiresAt);
      // No agreement id and no franchise UUID: this is a customer-facing letter.
      const html = `
<p>Dear Franchisee,</p>
<p>This is a reminder that your Ideal Play Abacus agreement for <strong>${customerScopeLabel(event)}</strong> is due to expire on <strong>${on}</strong>, ${horizon(event.daysRemaining)}.</p>
<p>To continue operating without interruption, your agreement needs to be renewed before this date. Renewals are prepared and issued by the Ideal Play Abacus team, so please get in touch with us to begin the process.</p>
<p>Once we have issued your renewal, it will appear in your franchisee portal for you to review, sign and pay.</p>
<p><a href="${ctx.loginUrl}">Open the franchisee portal</a></p>
<p>Thank you for being part of Ideal Play Abacus.</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { franchiseeId: event.franchiseeId },
          subject: `Your franchise agreement expires ${horizon(event.daysRemaining)}`,
          html,
        },
      ];
    },
  },

  /** CI advance warning: reaches the instructor directly, plus admins in-app. */
  [NotificationType.CI_AGREEMENT_EXPIRING_SOON]: {
    channels: { inApp: true, email: true },
    emailCategory: "partners",
    recipients: (event: AgreementExpiringSoonEvent) =>
      event.courseInstructorId != null
        ? [courseInstructor(event.courseInstructorId), ...ALL_ADMINS]
        : [...ALL_ADMINS],
    build: (event: AgreementExpiringSoonEvent, recipientType) => {
      const metadata = {
        ciAgreementId: event.agreementId,
        courseInstructorId: event.courseInstructorId,
        franchiseId: event.franchiseId,
        expiresAt: event.expiresAt,
        daysRemaining: event.daysRemaining,
        thresholdDays: event.thresholdDays,
      };
      const on = formatDate(event.expiresAt);
      // Branch on courseInstructor, never on admin: the catalog contract is that
      // an omitted recipientType keeps the admin copy.
      if (recipientType === NotificationRecipientType.courseInstructor) {
        return {
          title: `Your agreement expires ${horizon(event.daysRemaining)}`,
          body: `Your course instructor agreement expires on ${on}. Contact Ideal Play Abacus to arrange your renewal.`,
          action: { label: "View agreement", href: "/ci/agreement" },
          metadata,
        };
      }
      return {
        title: "CI agreement expiring soon",
        body: `A CI agreement${scopeLabel(event) ? ` — ${scopeLabel(event)} —` : ""} expires on ${on} (${horizon(event.daysRemaining)}).`,
        action: { label: "View CI agreements", href: "/admin/ci-agreements" },
        metadata,
      };
    },
    buildEmail: (event: AgreementExpiringSoonEvent, ctx) => {
      if (event.courseInstructorId == null) return [];
      const year = new Date().getFullYear();
      const on = formatDate(event.expiresAt);
      const html = `
<p>Dear Course Instructor,</p>
<p>This is a reminder that your Ideal Play Abacus course instructor agreement is due to expire on <strong>${on}</strong>, ${horizon(event.daysRemaining)}.</p>
<p>To continue teaching without interruption, please contact Ideal Play Abacus to arrange your renewal before this date.</p>
<p><a href="${ctx.ciLoginUrl}">Log in to the CI portal</a></p>
<p>Thank you for being part of Ideal Play Abacus.</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { courseInstructorId: event.courseInstructorId },
          subject: `Your Ideal Play Abacus agreement expires ${horizon(event.daysRemaining)}`,
          html,
        },
      ];
    },
  },

  /**
   * A renewal is now live for signature — either issued directly by an admin on
   * an already-expired agreement, or promoted automatically the day a scheduled
   * renewal's predecessor lapsed. Either way this is the franchisee's cue to act,
   * so it is the one renewal message that carries email.
   */
  [NotificationType.AGREEMENT_RENEWAL_ISSUED]: {
    channels: { inApp: true, email: true },
    emailCategory: "partners",
    recipients: (event: AgreementLifecycleEvent) => [
      franchisee(event.franchiseeId),
      ...ALL_ADMINS,
    ],
    build: (event: AgreementLifecycleEvent, recipientType) => {
      const scope = scopeLabel(event);
      const customerScope = customerScopeLabel(event);
      const metadata = {
        agreementId: event.agreementId,
        franchiseId: event.franchiseId,
        supersedesId: event.supersedesId ?? null,
        ...(event.programId != null ? { programId: event.programId } : {}),
      };
      if (recipientType === NotificationRecipientType.franchisee) {
        return {
          title: "Your renewal is ready to sign",
          body: `The renewal of your agreement for ${customerScope} has been issued. Review and sign it, then complete payment to continue without interruption.`,
          action: { label: "Review renewal", href: "/franchisee/agreement" },
          metadata,
        };
      }
      return {
        title: "Renewal issued",
        body: `${scope ? `The renewal for ${scope}` : "A renewal"} is now awaiting the franchisee's signature and payment.`,
        action: {
          label: "View agreements",
          href: "/admin/franchise?tab=agreements",
        },
        metadata,
      };
    },
    buildEmail: (event: AgreementLifecycleEvent, ctx) => {
      const year = new Date().getFullYear();
      const html = `
<p>Dear Franchisee,</p>
<p>Good news — the renewal of your Ideal Play Abacus agreement for <strong>${customerScopeLabel(event)}</strong> has been issued and is ready for you.</p>
<p>To complete your renewal, please:</p>
<ol>
<li>Open your franchisee portal</li>
<li>Review the renewal agreement and sign it</li>
<li>Complete the payment</li>
</ol>
<p>Your renewal takes effect once signing and payment are done, so please complete both to keep your operations running without interruption.</p>
<p><a href="${ctx.loginUrl}">Review and sign your renewal</a></p>
<p>If anything on the agreement looks wrong, contact us before signing and we will re-issue it.</p>
<p>Thank you for continuing with Ideal Play Abacus.</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { franchiseeId: event.franchiseeId },
          subject: "Your renewal agreement is ready to sign",
          html,
        },
      ];
    },
  },

  /** FRANCHISE/PROGRAM expiry: recipient-aware copy, franchisee + admins. */
  [NotificationType.AGREEMENT_EXPIRED]: {
    channels: { inApp: true, email: true },
    emailCategory: "partners",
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
      const scope = scopeLabel(event);
      if (recipientType === NotificationRecipientType.franchisee) {
        return {
          title: "Agreement expired",
          body: `Your agreement for ${customerScopeLabel(event)} has expired. Renewals are issued by Ideal Play Abacus — please contact us to restore operational access.`,
          action: { label: "View agreement", href: "/franchisee/agreement" },
          metadata,
        };
      }
      return {
        title: "Agreement expired",
        body: scope
          ? `The agreement for ${scope} has expired.`
          : "An agreement has expired.",
        action: {
          label: "View agreements",
          href: "/admin/franchise?tab=agreements",
        },
        metadata,
      };
    },
    /**
     * The lifecycle payload carries no expiresAt, so this mail cannot name the
     * date — and it should not: "has expired" needs none, and adding the field to
     * AgreementLifecycleEvent would make it meaningless on the other six event
     * names that share the class.
     */
    buildEmail: (event: AgreementLifecycleEvent, ctx) => {
      const year = new Date().getFullYear();
      const html = `
<p>Dear Franchisee,</p>
<p>Your Ideal Play Abacus agreement for <strong>${customerScopeLabel(event)}</strong> has now expired, and operational access has been paused until it is renewed.</p>
<p>Renewals are prepared and issued by the Ideal Play Abacus team. Please contact us and we will issue your renewal — once we have, it will appear in your franchisee portal for you to review, sign and pay.</p>
<p><a href="${ctx.loginUrl}">Open the franchisee portal</a></p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { franchiseeId: event.franchiseeId },
          subject: "Your franchise agreement has expired",
          html,
        },
      ];
    },
  },

  [NotificationType.CI_AGREEMENT_EXPIRED]: {
    channels: { inApp: true, email: true },
    emailCategory: "partners",
    // Null guard is load-bearing, not defensive: the catalog spec asserts
    // `recipients({})` is admin-only.
    recipients: (event: AgreementLifecycleEvent) =>
      event.courseInstructorId != null
        ? [courseInstructor(event.courseInstructorId), ...ALL_ADMINS]
        : [...ALL_ADMINS],
    build: (event: AgreementLifecycleEvent, recipientType) =>
      recipientType === NotificationRecipientType.courseInstructor
        ? {
            title: "Your agreement has expired",
            body: "Your course instructor agreement has expired. Contact Ideal Play Abacus to arrange your renewal.",
            action: { label: "View agreement", href: "/ci/agreement" },
            metadata: {
              ciAgreementId: event.agreementId,
              courseInstructorId: event.courseInstructorId,
              franchiseId: event.franchiseId,
            },
          }
        : {
            title: "CI agreement expired",
            body: scopeLabel(event)
              ? `A course instructor agreement for ${scopeLabel(event)} has expired.`
              : "A course instructor agreement has expired.",
            action: {
              label: "View CI agreements",
              href: "/admin/ci-agreements",
            },
            metadata: {
              ciAgreementId: event.agreementId,
              courseInstructorId: event.courseInstructorId,
              franchiseId: event.franchiseId,
            },
          },
    buildEmail: (event: AgreementLifecycleEvent, ctx) => {
      if (event.courseInstructorId == null) return [];
      const year = new Date().getFullYear();
      const html = `
<p>Dear Course Instructor,</p>
<p>Your Ideal Play Abacus course instructor agreement has now expired.</p>
<p>Please contact Ideal Play Abacus to arrange your renewal.</p>
<p><a href="${ctx.ciLoginUrl}">Log in to the CI portal</a></p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { courseInstructorId: event.courseInstructorId },
          subject: "Your Ideal Play Abacus agreement has expired",
          html,
        },
      ];
    },
  },

  [NotificationType.SHIPMENT_CREATED]: {
    channels: { inApp: true, email: false },
    recipients: (event: FulfillmentShipmentCreatedEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: FulfillmentShipmentCreatedEvent, recipientType) => ({
      title: "Shipment created",
      body: "A shipment was created for your order.",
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
    channels: { inApp: true, email: true },
    emailCategory: "payments",
    recipients: (event: OrderPaidEvent) => [
      franchisee(event.franchiseeId),
      ...ALL_ADMINS,
    ],
    build: (event: OrderPaidEvent, recipientType) =>
      recipientType === NotificationRecipientType.franchisee
        ? {
            title: "Payment received",
            body: `Your payment of ${inr(event.amount)} for order ${event.referenceId} was received.`,
            action: { label: "View orders", href: "/franchisee/orders" },
            metadata: {
              orderId: event.orderId,
              referenceId: event.referenceId,
              paymentId: event.paymentId,
            },
          }
        : {
            title: "Order payment received",
            body: `${inr(event.amount)} received from ${event.franchiseName || "a franchise"} for ${event.referenceId}.`,
            action: {
              label: "View orders",
              href: "/admin/operations?tab=orders",
            },
            metadata: {
              orderId: event.orderId,
              referenceId: event.referenceId,
              paymentId: event.paymentId,
              franchiseId: event.franchiseId,
            },
          },
    buildEmail: (event: OrderPaidEvent, ctx) => {
      const year = new Date().getFullYear();
      const txnRow = event.razorpayPaymentId
        ? `<strong>Transaction ID:</strong> ${event.razorpayPaymentId}<br/>`
        : "";
      const html = `
<p>Dear Partner,</p>
<p>We confirm receipt of your payment towards order ${event.referenceId}. The details are below.</p>
<p><strong>Amount Paid:</strong> ${inr(event.amount)}<br/>
<strong>Payment Date:</strong> ${formatDate(event.paidAt)}<br/>
<strong>Payment Method:</strong> ${paymentMethodLabel(event)}<br/>
${txnRow}<strong>Order Reference:</strong> ${event.referenceId}</p>
<p>Please retain this email for your records. Your order is being processed and its status is available on your <a href="${ctx.loginUrl}">partner portal</a>.</p>
<p>Regards,<br/>Team Ideal Play Abacus</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { franchiseeId: event.franchiseeId },
          subject: `Payment Received - ${event.referenceId}`,
          html,
        },
      ];
    },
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
    emailCategory: "partners",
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
    emailCategory: "partners",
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
    emailCategory: "partners",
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
    emailCategory: "partners",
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
    emailCategory: "payments",
    buildEmail: (event: ReceivablesInstallmentOverdueEvent, ctx) => {
      // Via formatDate, not `event.dueAt.toLocaleDateString(...)`: on the outbox
      // relay path dueAt is an ISO string, and calling a Date method on it threw
      // here — outside the dispatcher's per-message try/catch — so the retry
      // silently dropped the mail instead of delivering it.
      const dueDate = formatDate(event.dueAt);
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
  [NotificationType.CERTIFICATE_REQUESTED]: {
    channels: { inApp: true, email: true },
    emailCategory: "certificates",
    recipients: () => ALL_ADMINS,
    build: (event: CertificateRequestedEvent) => ({
      title: "Certificate request received",
      body: `${plural(event.totalStudents, "student")} from ${event.franchiseName || "a franchise"} awaiting certificate approval.`,
      action: {
        label: "Review requests",
        href: "/admin/students?tab=certificates",
      },
      metadata: {
        franchiseId: event.franchiseId,
        totalStudents: event.totalStudents,
      },
    }),
    buildEmail: (event: CertificateRequestedEvent, ctx) => {
      const year = new Date().getFullYear();
      const studentList = `<ul>${event.students
        .map(
          (s) =>
            `<li><strong>${s.studentName}</strong>${s.rollNo ? ` (${s.rollNo})` : ""}${s.levelName ? ` — ${s.levelName}` : ""}</li>`,
        )
        .join("")}</ul>`;
      const html = `
<p>Dear Partner,</p>
<p>We have received your certificate request submitted on ${formatDate(event.requestedAt)}. The following ${plural(event.totalStudents, "student")} ${event.totalStudents === 1 ? "is" : "are"} included:</p>
${studentList}
<p>Our team will review the request, and you will be notified once the certificates are issued. You can follow the status from your <a href="${ctx.loginUrl}">partner portal</a>.</p>
<p>Regards,<br/>Team Ideal Play Abacus</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { franchiseeId: event.franchiseeId },
          subject: `Certificate Request Received - ${plural(event.totalStudents, "student")}`,
          html,
        },
      ];
    },
  },

  [NotificationType.ID_CARD_REQUESTED]: {
    channels: { inApp: true, email: true },
    emailCategory: "certificates",
    recipients: () => ALL_ADMINS,
    build: (event: IdCardRequestedEvent) => ({
      title: "ID card request received",
      body: `${event.studentName}${event.rollNo ? ` (${event.rollNo})` : ""} from ${event.franchiseName || "a franchise"} awaiting ID card issue.`,
      action: { label: "Review requests", href: "/admin/students?tab=ids" },
      metadata: { studentId: event.studentId, franchiseId: event.franchiseId },
    }),
    buildEmail: (event: IdCardRequestedEvent, ctx) => {
      const year = new Date().getFullYear();
      const html = `
<p>Dear Partner,</p>
<p>We have received your ID card request for the following student:</p>
<p><strong>Student:</strong> ${event.studentName}<br/>
${event.rollNo ? `<strong>Roll No:</strong> ${event.rollNo}<br/>` : ""}<strong>Franchise:</strong> ${event.franchiseName || "your franchise"}<br/>
<strong>Request Date:</strong> ${formatDate(event.requestedAt)}</p>
<p>The ID card will be prepared and dispatched to your centre. You can follow the status from your <a href="${ctx.loginUrl}">partner portal</a>.</p>
<p>Regards,<br/>Team Ideal Play Abacus</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { franchiseeId: event.franchiseeId },
          subject: `ID Card Request Received - ${event.studentName}`,
          html,
        },
      ];
    },
  },

  [NotificationType.CERTIFICATE_ISSUED]: {
    channels: { inApp: false, email: true },
    emailCategory: "certificates",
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
      body: `${agreementKindLabel(event.kind)} has been signed by all parties.`,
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

  /**
   * Per-franchisee digest of students approaching their certificate deadline.
   * Franchisee only — no admin copy: these fan out per franchise, so ALL_ADMINS
   * would drop one admin row per franchise every morning. Admins already see
   * AT_RISK via the lifecycle list.
   */
  [NotificationType.STUDENTS_EXPIRING_SOON]: {
    channels: { inApp: true, email: true },
    emailCategory: "partners",
    recipients: (event: StudentLifecycleExpiringSoonEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: StudentLifecycleExpiringSoonEvent) => {
      const rows: StudentLifecycleDigestRow[] = event.students ?? [];
      const count = rows.length;
      const names = rows.slice(0, 3).map((s) => s.name).join(", ");
      const preview = count > 3 ? `${names} and ${count - 3} more` : names;
      return {
        title:
          count > 1
            ? `${count} students approaching their certificate deadline`
            : "A student is approaching their certificate deadline",
        body: `${preview} — a certificate must be issued before the deadline or the student is deactivated.`,
        action: { label: "View students", href: "/franchisee/students" },
        metadata: {
          franchiseId: event.franchiseId,
          threshold: event.threshold,
          studentIds: rows.map((s) => s.studentId),
        },
      };
    },
    buildEmail: (event: StudentLifecycleExpiringSoonEvent, ctx) => {
      const rows: StudentLifecycleDigestRow[] = event.students ?? [];
      if (!rows.length) return [];
      const year = new Date().getFullYear();
      const count = rows.length;
      const html = `
<p>Dear Franchisee,</p>
<p>${count > 1 ? `${plural(count, "student")} at` : "One student at"} <strong>${event.franchiseName}</strong> ${count > 1 ? "are" : "is"} approaching the certificate deadline for their current level.</p>
${studentDeadlineList(rows)}
<p>If a certificate is not issued by the deadline, the student is automatically deactivated.</p>
<p><a href="${ctx.loginUrl}">Open the franchisee portal</a></p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { franchiseeId: event.franchiseeId },
          subject:
            count > 1
              ? `${count} students approaching their certificate deadline`
              : `Certificate deadline approaching - ${rows[0].name}`,
          html,
        },
      ];
    },
  },

  /** Per-franchisee digest of students deactivated for a missed deadline. */
  [NotificationType.STUDENTS_INVALIDATED]: {
    channels: { inApp: true, email: true },
    emailCategory: "partners",
    recipients: (event: StudentLifecycleInvalidatedEvent) => [
      franchisee(event.franchiseeId),
    ],
    build: (event: StudentLifecycleInvalidatedEvent) => {
      const rows: StudentLifecycleDigestRow[] = event.students ?? [];
      const count = rows.length;
      const names = rows.slice(0, 3).map((s) => s.name).join(", ");
      const preview = count > 3 ? `${names} and ${count - 3} more` : names;
      return {
        title:
          count > 1
            ? `${count} students deactivated`
            : "A student was deactivated",
        body: `${preview} — deactivated because the certificate for the current level was not issued before the deadline. Contact Abacus to reactivate.`,
        action: { label: "View students", href: "/franchisee/students" },
        metadata: {
          franchiseId: event.franchiseId,
          reason: event.reason,
          studentIds: rows.map((s) => s.studentId),
        },
      };
    },
    buildEmail: (event: StudentLifecycleInvalidatedEvent, ctx) => {
      const rows: StudentLifecycleDigestRow[] = event.students ?? [];
      if (!rows.length) return [];
      const year = new Date().getFullYear();
      const count = rows.length;
      const html = `
<p>Dear Franchisee,</p>
<p>${count > 1 ? plural(count, "student") : "One student"} at <strong>${event.franchiseName}</strong> ${count > 1 ? "have" : "has"} been deactivated because the certificate for their current level was not issued before the deadline.</p>
${studentDeadlineList(rows)}
<p>Contact Abacus if you need a student reactivated.</p>
<p><a href="${ctx.loginUrl}">Open the franchisee portal</a></p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { franchiseeId: event.franchiseeId },
          subject:
            count > 1
              ? `${count} students deactivated - certificate deadline missed`
              : `${rows[0].name} deactivated - certificate deadline missed`,
          html,
        },
      ];
    },
  },

  [NotificationType.TRAINING_SESSION_ASSIGNED]: {
    channels: { inApp: true, email: true },
    emailCategory: "partners",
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
    buildEmail: (event: CiTrainingSessionAssignedEvent, ctx) => {
      const year = new Date().getFullYear();
      const html = `
<p>Dear Instructor,</p>
<p>You have been assigned to a training session. The details are below.</p>
<p><strong>Session Date:</strong> ${formatDateOnly(event.sessionDate)}${
        event.region ? `<br/><strong>Region:</strong> ${event.region}` : ""
      }</p>
<p>Please ensure you are available on the scheduled date. Full session details are available on your <a href="${ctx.ciLoginUrl}">instructor portal</a>.</p>
<p>Regards,<br/>Team Ideal Play Abacus</p>
<p>&copy; ${year} Ideal Play Abacus</p>
    `.trim();
      return [
        {
          recipient: { courseInstructorId: event.instructorId },
          subject: `Training Session Scheduled - ${formatDateOnly(event.sessionDate)}`,
          html,
        },
      ];
    },
  },

  [NotificationType.STUDENT_CHAT]: studentAlert("New message"),
  [NotificationType.STUDENT_ATTENDANCE]: studentAlert("Attendance update"),
  [NotificationType.STUDENT_BIRTHDAY]: studentAlert("Happy Birthday"),
  [NotificationType.STUDENT_CLASS_REMINDER]: studentAlert("Class reminder"),
  [NotificationType.STUDENT_FEE_DUE]: studentAlert("Fee due"),
  [NotificationType.STUDENT_COMPETITION]: studentAlert("Competition update"),
};

function studentAlert(fallbackTitle: string): NotificationCatalogEntry {
  return {
    channels: { inApp: true, email: false },
    recipients: (event: { studentId?: number }) =>
      event.studentId
        ? [
            {
              audience: "user",
              recipientType: NotificationRecipientType.student,
              recipientId: event.studentId,
            },
          ]
        : [],
    build: (event: { title?: string; body?: string }) => ({
      title: event.title || fallbackTitle,
      body: event.body || "",
    }),
  };
}
