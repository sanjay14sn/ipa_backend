import { NotificationRecipientType } from "@shared/enums/domain.enums";
import { NotificationType } from "./notification-types";

export interface NotificationAction {
  label: string;
  href: string;
}

export interface NotificationContent {
  title: string;
  body: string;
  action?: NotificationAction;
}

type NotificationMetadata = Record<string, unknown>;

function readNumber(
  metadata: NotificationMetadata,
  key: string,
): number | null {
  const value = metadata[key];
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function readString(
  metadata: NotificationMetadata,
  key: string,
): string | null {
  const value = metadata[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Returns true when `t` is a known NotificationType enum value.
 * Used to route unknown string values to the generic fallback without
 * silencing the compile-time exhaustiveness check inside buildForKnownType.
 */
function isNotificationType(t: string): t is NotificationType {
  return Object.values(NotificationType).includes(t as NotificationType);
}

/**
 * Inner dispatcher that accepts only typed enum values.
 * The `default` branch's `never` cast is a compile-time exhaustiveness guard:
 * adding a new NotificationType member without a case here will be a type error.
 *
 * `recipientType` makes shared types recipient-aware: ORDER_SHIPPED,
 * ORDER_BACKORDERED and SHIPMENT_CREATED are franchisee-targeted sends, and a
 * franchisee clicking an `/admin/...` href lands on the admin login (audit
 * F10). Omitted recipientType keeps the historical admin hrefs.
 */
function buildForKnownType(
  type: NotificationType,
  metadata: NotificationMetadata,
  recipientType?: NotificationRecipientType,
): NotificationContent {
  const forFranchisee = recipientType === NotificationRecipientType.franchisee;
  switch (type) {
    case NotificationType.ORDER_SHIPPED: {
      const orderId = readNumber(metadata, "orderId");
      return {
        title: "Order shipped",
        body: orderId
          ? `Order #${orderId} has been shipped.`
          : "An order has been shipped.",
        action: forFranchisee
          ? { label: "View order", href: "/franchisee/orders" }
          : { label: "View order", href: "/admin/operations?tab=orders" },
      };
    }
    case NotificationType.ORDER_BACKORDERED: {
      const orderId = readNumber(metadata, "orderId");
      return {
        title: "Order backordered",
        body: orderId
          ? `Order #${orderId} is waiting for stock before shipment.`
          : "An order is waiting for stock before shipment.",
        action: forFranchisee
          ? { label: "View order", href: "/franchisee/orders" }
          : { label: "View order", href: "/admin/operations?tab=orders" },
      };
    }
    case NotificationType.LOW_STOCK: {
      const itemName = readString(metadata, "itemName");
      const locationCode = readString(metadata, "locationCode");
      const availableQty = readNumber(metadata, "availableQty");
      const reorderPoint = readNumber(metadata, "reorderPoint");
      const hasFullData =
        itemName &&
        locationCode &&
        availableQty !== null &&
        reorderPoint !== null;
      return {
        title: "Low stock detected",
        body: hasFullData
          ? `${itemName} at ${locationCode} has ${availableQty} available against reorder point ${reorderPoint}.`
          : "An inventory item is below its reorder point.",
        action: { label: "View inventory", href: "/admin/inventory" },
      };
    }
    case NotificationType.AGREEMENT_PENDING_SIGNATURE:
      return {
        title: "Agreement ready for signature",
        body: "Please review and sign your agreement. Payment will be available after signing.",
        action: { label: "Open agreement", href: "/franchisee/agreement" },
      };
    case NotificationType.PAYMENT_RECEIVED:
      return {
        title: "Payment received",
        body: "Your payment was recorded successfully.",
        action: { label: "View payments", href: "/franchisee/franchise" },
      };
    case NotificationType.FRANCHISE_APPROVED:
      return {
        title: "Franchise approved",
        body: "A franchise application was approved.",
        action: {
          label: "View franchises",
          href: "/admin/franchise?tab=applications",
        },
      };
    case NotificationType.RECEIVABLE_ITEM_PAID:
      return {
        title: "Installment payment recorded",
        body: "Your installment payment was recorded successfully.",
        action: { label: "View agreement", href: "/franchisee/franchise" },
      };
    case NotificationType.RECEIVABLE_REMINDER:
      return {
        title: "Payment reminder",
        body: "A scheduled payment needs your attention.",
        action: { label: "View agreement", href: "/franchisee/franchise" },
      };
    case NotificationType.AGREEMENT_HOLD_APPLIED:
      return {
        title: "Agreement access restricted",
        body: "Please resolve the payment issue to restore operational access.",
        action: { label: "View agreement", href: "/franchisee/franchise" },
      };
    case NotificationType.AGREEMENT_HOLD_CLEARED:
      return {
        title: "Agreement access restored",
        body: "Your operational access has been restored.",
        action: { label: "View agreement", href: "/franchisee/franchise" },
      };
    case NotificationType.ORDER_PLACED:
    case NotificationType.ORDER_CREATED: {
      const orderId = readNumber(metadata, "orderId");
      return {
        title: "Order created",
        body: orderId
          ? `Order #${orderId} is being processed.`
          : "Your order is being processed.",
        action: { label: "View orders", href: "/franchisee/orders" },
      };
    }
    case NotificationType.ORDER_CANCELLED: {
      const orderId = readNumber(metadata, "orderId");
      return {
        title: "Order cancelled",
        body: orderId
          ? `Order #${orderId} was cancelled.`
          : "An order was cancelled.",
        action: { label: "View orders", href: "/franchisee/orders" },
      };
    }
    case NotificationType.REPLENISHMENT_DRAFT_CREATED:
      return {
        title: "Draft purchase order created",
        body: "A draft purchase order is ready for review.",
        action: {
          label: "View procurement",
          href: "/admin/operations?tab=procurement",
        },
      };
    case NotificationType.CI_CREDENTIALS_ISSUED:
      return {
        title: "Course instructor credentials issued",
        body: "Course instructor portal credentials were issued.",
        action: {
          label: "View instructors",
          href: "/admin/course-instructors",
        },
      };
    case NotificationType.CI_AGREEMENT_ISSUED:
      return {
        title: "CI agreement pending signature",
        body: "A course instructor agreement is awaiting signature.",
        action: {
          label: "View agreements",
          href: "/admin/franchise?tab=agreements",
        },
      };
    case NotificationType.SHIPMENT_CREATED:
      return {
        title: "Shipment created",
        body: "A shipment was created for an order.",
        action: forFranchisee
          ? { label: "View orders", href: "/franchisee/orders" }
          : { label: "View shipping", href: "/admin/shipping" },
      };
    case NotificationType.AGREEMENT_EXPIRED: {
      const agreementId = readNumber(metadata, "agreementId");
      const franchiseId = readString(metadata, "franchiseId");
      return forFranchisee
        ? {
            title: "Agreement expired",
            body: "Your franchise agreement has expired. Renew to restore operational access.",
            action: { label: "View agreement", href: "/franchisee/agreement" },
          }
        : {
            title: "Agreement expired",
            body:
              agreementId && franchiseId
                ? `Agreement #${agreementId} for franchise ${franchiseId} has expired.`
                : "A franchise agreement has expired.",
            action: {
              label: "View agreements",
              href: "/admin/franchise?tab=agreements",
            },
          };
    }
    case NotificationType.CI_AGREEMENT_EXPIRED: {
      const ciAgreementId = readNumber(metadata, "ciAgreementId");
      const courseInstructorId = readNumber(metadata, "courseInstructorId");
      return {
        title: "CI agreement expired",
        body:
          ciAgreementId && courseInstructorId
            ? `CI agreement #${ciAgreementId} for instructor #${courseInstructorId} has expired.`
            : "A course instructor agreement has expired.",
        action: { label: "View CI agreements", href: "/admin/ci-agreements" },
      };
    }
    case NotificationType.ORDER_PAID: {
      const orderId = readNumber(metadata, "orderId");
      return {
        title: "Order paid",
        body: orderId
          ? `Order #${orderId} payment was confirmed and your order is being processed.`
          : "Your order payment was confirmed and your order is being processed.",
        action: { label: "View orders", href: "/franchisee/orders" },
      };
    }
    case NotificationType.OUTBOX_EVENT_EXHAUSTED: {
      const eventName = readString(metadata, "eventName");
      const aggregateId = readString(metadata, "aggregateId");
      return {
        title: "Event delivery failed permanently",
        body:
          eventName && aggregateId
            ? `Event ${eventName} for aggregate ${aggregateId} could not be delivered after repeated retries and needs manual follow-up.`
            : "A domain event could not be delivered after repeated retries and needs manual follow-up.",
        action: { label: "Open dashboard", href: "/admin/dashboard" },
      };
    }
    default: {
      // Compile-time exhaustiveness guard: if a new NotificationType is added
      // without a matching case above, this line will produce a type error.
      const _exhaustive: never = type;
      throw new Error(`Unhandled NotificationType: ${_exhaustive}`);
    }
  }
}

export function buildNotificationContent(
  type: NotificationType | string,
  metadata: NotificationMetadata = {},
  recipientType?: NotificationRecipientType,
): NotificationContent {
  if (isNotificationType(type)) {
    return buildForKnownType(type, metadata, recipientType);
  }
  // Generic fallback only for unknown string values (not enum members)
  return {
    title: "Notification",
    body: "There is a new update in your account.",
  };
}
