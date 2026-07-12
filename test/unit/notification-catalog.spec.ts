import {
  NOTIFICATION_CATALOG,
  InAppTarget,
} from "../../src/modules/communications/domain/notification-catalog";
import { NotificationType } from "../../src/modules/communications/domain/notification-types";
import { NotificationRecipientType } from "@shared/enums/domain.enums";

describe("notification catalog", () => {
  describe("channel-matrix invariants", () => {
    const allTypes = Object.values(NotificationType);

    it.each(allTypes)("%s has a catalog entry", (type) => {
      expect(NOTIFICATION_CATALOG[type]).toBeDefined();
    });

    it.each(allTypes)(
      "%s: inApp channel implies build + recipients; email implies buildEmail",
      (type) => {
        const entry = NOTIFICATION_CATALOG[type];
        if (entry.channels.inApp) {
          expect(typeof entry.build).toBe("function");
          expect(typeof entry.recipients).toBe("function");
        }
        if (entry.channels.email) {
          expect(typeof entry.buildEmail).toBe("function");
        }
        expect(entry.channels.inApp || entry.channels.email).toBe(true);
      },
    );
  });

  describe("recipient-aware hrefs (F10) — shared types land in the recipient's own portal", () => {
    const cases: Array<[NotificationType, Record<string, unknown>, string]> = [
      [NotificationType.ORDER_SHIPPED, { orderId: 10, dcPdfPath: "/dc" }, "/admin/operations?tab=orders"],
      [NotificationType.ORDER_BACKORDERED, { orderId: 10 }, "/admin/operations?tab=orders"],
      [NotificationType.SHIPMENT_CREATED, { shipmentId: 3, orderId: 10 }, "/admin/shipping"],
    ];

    it.each(cases)("%s: franchisee recipients get their own portal", (type, payload) => {
      const content = NOTIFICATION_CATALOG[type].build!(
        payload,
        NotificationRecipientType.franchisee,
      );
      expect(content.action?.href).toBe("/franchisee/orders");
    });

    it.each(cases)("%s: admin recipients keep the admin href", (type, payload, adminHref) => {
      const content = NOTIFICATION_CATALOG[type].build!(
        payload,
        NotificationRecipientType.admin,
      );
      expect(content.action?.href).toBe(adminHref);
    });

    it.each(cases)(
      "%s: omitted recipientType keeps the historical admin href",
      (type, payload, adminHref) => {
        const content = NOTIFICATION_CATALOG[type].build!(payload);
        expect(content.action?.href).toBe(adminHref);
      },
    );
  });

  describe("agreement expiry templates (F31) — kind-aware", () => {
    const expiredEvent = { agreementId: 11, franchiseId: "FR-1", franchiseeId: 9 };

    it("AGREEMENT_EXPIRED: franchisee recipients get the renewal CTA into their own portal", () => {
      const content = NOTIFICATION_CATALOG[NotificationType.AGREEMENT_EXPIRED].build!(
        expiredEvent,
        NotificationRecipientType.franchisee,
      );
      expect(content.title).toBe("Agreement expired");
      expect(content.body).toContain("Renew");
      expect(content.action).toEqual({
        label: "View agreement",
        href: "/franchisee/agreement",
      });
    });

    it("AGREEMENT_EXPIRED: admin recipients get the identifying body and admin view", () => {
      const content = NOTIFICATION_CATALOG[NotificationType.AGREEMENT_EXPIRED].build!(
        expiredEvent,
        NotificationRecipientType.admin,
      );
      expect(content.body).toContain("#11");
      expect(content.body).toContain("FR-1");
      expect(content.action?.href).toBe("/admin/franchise?tab=agreements");
    });

    it("AGREEMENT_EXPIRED targets the franchisee AND all admins", () => {
      const targets = NOTIFICATION_CATALOG[NotificationType.AGREEMENT_EXPIRED].recipients!(
        expiredEvent,
      );
      expect(targets).toContainEqual({
        audience: "user",
        recipientType: NotificationRecipientType.franchisee,
        recipientId: 9,
      });
      expect(targets).toContainEqual({ audience: "all-admins" });
    });

    it("CI_AGREEMENT_EXPIRED: admin-only template deep-links to the CI agreements page", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.CI_AGREEMENT_EXPIRED];
      const content = entry.build!({ agreementId: 21, courseInstructorId: 9 });
      expect(content.title).toBe("CI agreement expired");
      expect(content.body).toContain("#21");
      expect(content.action).toEqual({
        label: "View CI agreements",
        href: "/admin/ci-agreements",
      });
      expect(entry.recipients!({})).toEqual([{ audience: "all-admins" }]);
    });
  });

  describe("new types of the partner-flow release", () => {
    it("FRANCHISE_ACTIVATED gained an in-app row for the franchisee (email retained)", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.FRANCHISE_ACTIVATED];
      expect(entry.channels).toEqual({ inApp: true, email: true });
      const event = {
        franchiseId: "FR-1",
        franchiseeId: 9,
        franchiseName: "Alpha",
        franchiseeName: "Owner",
        franchiseeEmail: "o@x.com",
      };
      expect(entry.recipients!(event)).toEqual([
        {
          audience: "user",
          recipientType: NotificationRecipientType.franchisee,
          recipientId: 9,
        },
      ]);
      const content = entry.build!(event);
      expect(content.title).toBe("Franchise activated");
      expect(content.body).toContain("Alpha");
      expect(content.action?.href).toBe("/franchisee/franchise");
    });

    it("AGREEMENT_FULLY_SIGNED notifies all admins with the agreement id", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.AGREEMENT_FULLY_SIGNED];
      expect(entry.channels).toEqual({ inApp: true, email: false });
      expect(entry.recipients!({})).toEqual([{ audience: "all-admins" }]);
      const content = entry.build!({
        agreementId: 5,
        kind: "PROGRAM",
        franchiseId: "FR-1",
        programId: 2,
        courseInstructorId: null,
      });
      expect(content.title).toBe("Agreement fully signed");
      expect(content.body).toContain("#5");
      expect(content.metadata).toMatchObject({ agreementId: 5, programId: 2 });
      expect(content.metadata).not.toHaveProperty("courseInstructorId");
    });

    it("TRAINING_SESSION_ASSIGNED targets the course instructor with the session date", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.TRAINING_SESSION_ASSIGNED];
      expect(entry.channels).toEqual({ inApp: true, email: false });
      const event = {
        instructorId: 42,
        trainingId: 7,
        trainingLevelId: 3,
        sessionId: 12,
        sessionDate: "2026-08-01",
        region: "WB",
      };
      const targets: InAppTarget[] = entry.recipients!(event);
      expect(targets).toEqual([
        {
          audience: "user",
          recipientType: NotificationRecipientType.courseInstructor,
          recipientId: 42,
        },
      ]);
      const content = entry.build!(event);
      expect(content.body).toContain("2026-08-01");
      expect(content.metadata).toMatchObject({ sessionId: 12, trainingId: 7 });
    });
  });

  describe("email-only funnel types create no in-app rows", () => {
    const emailOnly = [
      NotificationType.FRANCHISE_APPLICATION_SUBMITTED,
      NotificationType.FRANCHISEE_CREDENTIALS_ISSUED,
      NotificationType.FRANCHISE_REJECTED,
      NotificationType.INSTALLMENT_OVERDUE,
      NotificationType.CERTIFICATE_ISSUED,
    ];

    it.each(emailOnly)("%s is email-only", (type) => {
      expect(NOTIFICATION_CATALOG[type].channels).toEqual({
        inApp: false,
        email: true,
      });
    });

    it("FRANCHISE_APPLICATION_SUBMITTED skips silently when the event has no email", () => {
      const mails = NOTIFICATION_CATALOG[
        NotificationType.FRANCHISE_APPLICATION_SUBMITTED
      ].buildEmail!({ franchiseeEmail: "  " }, {
        loginUrl: "http://x",
        ciLoginUrl: "http://y",
      });
      expect(mails).toEqual([]);
    });
  });

  describe("outbox exhaustion admin alert", () => {
    it("carries the event name and aggregate id", () => {
      const content = NOTIFICATION_CATALOG[
        NotificationType.OUTBOX_EVENT_EXHAUSTED
      ].build!({
        outboxEventId: 9,
        eventName: "payment.captured",
        aggregateId: "77",
        failureReason: "listener blew up",
      });
      expect(content.title).toBe("Event delivery failed permanently");
      expect(content.body).toContain("payment.captured");
      expect(content.body).toContain("77");
      expect(content.action).toEqual({
        label: "Open dashboard",
        href: "/admin/dashboard",
      });
    });
  });
});
