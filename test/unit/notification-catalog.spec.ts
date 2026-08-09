import {
  NOTIFICATION_CATALOG,
  InAppTarget,
} from "../../src/modules/communications/domain/notification-catalog";
import { NotificationType } from "../../src/modules/communications/domain/notification-types";
import { NotificationRecipientType } from "@shared/enums/domain.enums";

/**
 * en-IN abbreviates September as "Sep" or "Sept" depending on the ICU build, so
 * assert the shape rather than pinning one spelling. The point of these
 * assertions is that a date was rendered at all, not which abbreviation ICU
 * chose; the parity tests below are what pin formatting consistency.
 */
const SEP_30_2026 = /30 Sept? 2026/;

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

    it("AGREEMENT_EXPIRED: admin body carries no raw ids; the record rides in metadata + href", () => {
      const content = NOTIFICATION_CATALOG[NotificationType.AGREEMENT_EXPIRED].build!(
        expiredEvent,
        NotificationRecipientType.admin,
      );
      expect(content.body).not.toContain("#11");
      expect(content.body).not.toContain("FR-1");
      expect(content.metadata).toMatchObject({ agreementId: 11 });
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
      expect(content.body).not.toContain("#21");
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
      expect(content.body).not.toContain("#5");
      expect(content.body).toContain("program agreement");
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

  describe("expiry advance warnings", () => {
    const CTX = { loginUrl: "http://portal", ciLoginUrl: "http://ci" };
    const EXPIRES = "2026-09-30T00:00:00.000Z";

    // A realistic franchiseId: it is a UUID in production, which is exactly what
    // must never appear in franchisee-facing copy.
    const FRANCHISE_UUID = "019fdb19-9333-7b5a-8bd6-4855c0069321";
    const soonEvent = (overrides: Record<string, unknown> = {}) => ({
      agreementId: 21,
      kind: "FRANCHISE",
      franchiseId: FRANCHISE_UUID,
      franchiseeId: 9,
      programId: null,
      courseInstructorId: null,
      franchiseName: "Alpha Centre",
      expiresAt: EXPIRES,
      daysRemaining: 30,
      thresholdDays: 30,
      ...overrides,
    });

    it.each([
      NotificationType.AGREEMENT_EXPIRING_SOON,
      NotificationType.CI_AGREEMENT_EXPIRING_SOON,
      NotificationType.AGREEMENT_EXPIRED,
      NotificationType.CI_AGREEMENT_EXPIRED,
      NotificationType.STUDENTS_EXPIRING_SOON,
      NotificationType.STUDENTS_INVALIDATED,
    ])("%s reaches both channels", (type) => {
      expect(NOTIFICATION_CATALOG[type].channels).toEqual({
        inApp: true,
        email: true,
      });
    });

    it("AGREEMENT_EXPIRING_SOON lands each recipient in their own portal", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.AGREEMENT_EXPIRING_SOON];
      const forFranchisee = entry.build!(
        soonEvent(),
        NotificationRecipientType.franchisee,
      );
      expect(forFranchisee.action?.href).toBe("/franchisee/agreement");
      expect(forFranchisee.title).toContain("in 30 days");

      const forAdmin = entry.build!(soonEvent(), NotificationRecipientType.admin);
      expect(forAdmin.action?.href).toBe("/admin/franchise?tab=agreements");
      expect(forAdmin.body).toContain("Alpha Centre");
      expect(forAdmin.body).not.toContain("#21");
    });

    it("AGREEMENT_EXPIRING_SOON mails the franchisee by id", () => {
      const mails = NOTIFICATION_CATALOG[
        NotificationType.AGREEMENT_EXPIRING_SOON
      ].buildEmail!(soonEvent(), CTX);
      expect(mails).toHaveLength(1);
      expect(mails[0].recipient).toEqual({ franchiseeId: 9 });
      expect(mails[0].html).toMatch(SEP_30_2026);
      expect(mails[0].html).toContain(CTX.loginUrl);
    });

    /**
     * Customer-facing copy must read like a letter, not a database row. The
     * franchise UUID and the internal agreement number both leaked into the
     * first version of this mail.
     */
    it("keeps internal identifiers out of franchisee-facing copy", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.AGREEMENT_EXPIRING_SOON];
      const html = entry.buildEmail!(soonEvent(), CTX)[0].html;
      expect(html).toContain("Alpha Centre");
      expect(html).not.toContain(FRANCHISE_UUID);
      expect(html).not.toContain("#21");

      const inApp = entry.build!(
        soonEvent(),
        NotificationRecipientType.franchisee,
      );
      expect(inApp.body).toContain("Alpha Centre");
      expect(inApp.body).not.toContain(FRANCHISE_UUID);
      expect(inApp.body).not.toContain("#21");
    });

    it("tells the franchisee to contact Abacus, since renewal is admin-issued", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.AGREEMENT_EXPIRING_SOON];
      expect(entry.buildEmail!(soonEvent(), CTX)[0].html).toContain(
        "issued by the Ideal Play Abacus team",
      );
      expect(
        entry.build!(soonEvent(), NotificationRecipientType.franchisee).body,
      ).toContain("contact Ideal Play Abacus");
    });

    it("names the scope for admins without leaking record ids", () => {
      const forAdmin = NOTIFICATION_CATALOG[
        NotificationType.AGREEMENT_EXPIRING_SOON
      ].build!(soonEvent(), NotificationRecipientType.admin);
      expect(forAdmin.body).not.toContain("#21");
      expect(forAdmin.body).toContain("Alpha Centre");
      // Nudges the admin to prepare the renewal early — the whole point of T-30.
      expect(forAdmin.body).toContain("Issue the renewal now");
    });

    it("AGREEMENT_EXPIRED copy points at Abacus rather than a self-serve button", () => {
      const html = NOTIFICATION_CATALOG[
        NotificationType.AGREEMENT_EXPIRED
      ].buildEmail!({ agreementId: 21, franchiseId: FRANCHISE_UUID, franchiseeId: 9 }, CTX)[0].html;
      expect(html).not.toContain(FRANCHISE_UUID);
      expect(html).not.toContain("#21");
      expect(html).toContain("issued by the Ideal Play Abacus team");
    });

    it("phrases the horizon naturally rather than 'in 0 days'", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.AGREEMENT_EXPIRING_SOON];
      const today = entry.build!(
        soonEvent({ daysRemaining: 0 }),
        NotificationRecipientType.franchisee,
      );
      expect(today.title).toBe("Agreement expires today");
      const tomorrow = entry.build!(
        soonEvent({ daysRemaining: 1 }),
        NotificationRecipientType.franchisee,
      );
      expect(tomorrow.title).toBe("Agreement expires tomorrow");
    });

    it("CI_AGREEMENT_EXPIRING_SOON reaches the instructor and the admins", () => {
      const entry =
        NOTIFICATION_CATALOG[NotificationType.CI_AGREEMENT_EXPIRING_SOON];
      const event = soonEvent({ kind: "CI", courseInstructorId: 9 });

      expect(entry.recipients!(event)).toEqual([
        {
          audience: "user",
          recipientType: NotificationRecipientType.courseInstructor,
          recipientId: 9,
        },
        { audience: "all-admins" },
      ]);

      const forCi = entry.build!(event, NotificationRecipientType.courseInstructor);
      expect(forCi.action?.href).toBe("/ci/agreement");

      const mails = entry.buildEmail!(event, CTX);
      expect(mails[0].recipient).toEqual({ courseInstructorId: 9 });
      expect(mails[0].html).toContain(CTX.ciLoginUrl);
    });

    it("CI_AGREEMENT_EXPIRING_SOON degrades to admin-only without an instructor", () => {
      const entry =
        NOTIFICATION_CATALOG[NotificationType.CI_AGREEMENT_EXPIRING_SOON];
      const event = soonEvent({ kind: "CI", courseInstructorId: null });
      expect(entry.recipients!(event)).toEqual([{ audience: "all-admins" }]);
      expect(entry.buildEmail!(event, CTX)).toEqual([]);
      // Omitted recipientType must still yield the admin copy.
      expect(entry.build!(event).action?.href).toBe("/admin/ci-agreements");
    });

    it("CI_AGREEMENT_EXPIRED now also reaches the instructor", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.CI_AGREEMENT_EXPIRED];
      const event = { agreementId: 21, courseInstructorId: 9, franchiseId: "FR-1" };

      const forCi = entry.build!(
        event,
        NotificationRecipientType.courseInstructor,
      );
      expect(forCi.action?.href).toBe("/ci/agreement");

      const mails = entry.buildEmail!(event, CTX);
      expect(mails[0].recipient).toEqual({ courseInstructorId: 9 });
    });

    it("AGREEMENT_EXPIRED now mails the franchisee", () => {
      const mails = NOTIFICATION_CATALOG[
        NotificationType.AGREEMENT_EXPIRED
      ].buildEmail!({ agreementId: 21, franchiseId: "FR-1", franchiseeId: 9 }, CTX);
      expect(mails).toHaveLength(1);
      expect(mails[0].recipient).toEqual({ franchiseeId: 9 });
      expect(mails[0].subject).toBe("Your franchise agreement has expired");
    });

    describe("scope naming — franchise and program, never raw ids", () => {
      const lifecycle = (overrides: Record<string, unknown> = {}) => ({
        agreementId: 21,
        franchiseId: FRANCHISE_UUID,
        franchiseeId: 9,
        programId: 4,
        franchiseName: "Alpha Centre",
        programName: "Junior Abacus",
        ...overrides,
      });

      it("names the franchise AND program in AGREEMENT_EXPIRED", () => {
        const entry = NOTIFICATION_CATALOG[NotificationType.AGREEMENT_EXPIRED];
        const forFranchisee = entry.build!(
          lifecycle(),
          NotificationRecipientType.franchisee,
        );
        expect(forFranchisee.body).toContain("Alpha Centre — Junior Abacus");
        expect(forFranchisee.body).not.toContain(FRANCHISE_UUID);

        const html = entry.buildEmail!(lifecycle(), CTX)[0].html;
        expect(html).toContain("Alpha Centre — Junior Abacus");
        expect(html).not.toContain(FRANCHISE_UUID);
      });

      it("shows just the franchise when the agreement is not program-scoped", () => {
        const content = NOTIFICATION_CATALOG[
          NotificationType.AGREEMENT_EXPIRED
        ].build!(
          lifecycle({ programId: null, programName: null }),
          NotificationRecipientType.franchisee,
        );
        // The scope is the franchise alone — no dangling separator or program.
        expect(content.body).toContain("for Alpha Centre has expired");
        expect(content.body).not.toContain("Junior Abacus");
      });

      /**
       * Most lifecycle emitters leave the name fields unset. Admin copy may fall
       * back to ids; customer copy must NOT — that fallback is how the UUID
       * reached a franchisee in the first place.
       */
      it("degrades customer copy to neutral wording when names are missing", () => {
        const entry = NOTIFICATION_CATALOG[NotificationType.AGREEMENT_EXPIRED];
        const bare = { agreementId: 21, franchiseId: FRANCHISE_UUID, franchiseeId: 9 };

        const forFranchisee = entry.build!(
          bare,
          NotificationRecipientType.franchisee,
        );
        expect(forFranchisee.body).not.toContain(FRANCHISE_UUID);
        expect(forFranchisee.body).toContain("your franchise");

        expect(entry.buildEmail!(bare, CTX)[0].html).not.toContain(FRANCHISE_UUID);
      });

      it("degrades admin copy to neutral wording too — ids stay in metadata", () => {
        const forAdmin = NOTIFICATION_CATALOG[
          NotificationType.AGREEMENT_EXPIRED
        ].build!(
          { agreementId: 21, franchiseId: FRANCHISE_UUID, franchiseeId: 9 },
          NotificationRecipientType.admin,
        );
        expect(forAdmin.body).not.toContain("#21");
        expect(forAdmin.body).not.toContain(FRANCHISE_UUID);
        expect(forAdmin.body).toBe("An agreement has expired.");
        expect(forAdmin.metadata).toMatchObject({ agreementId: 21 });
      });
    });

    describe("renewal issued", () => {
      const renewal = {
        agreementId: 30,
        kind: "FRANCHISE",
        franchiseId: FRANCHISE_UUID,
        franchiseeId: 9,
        programId: 4,
        supersedesId: 21,
        franchiseName: "Alpha Centre",
        programName: "Junior Abacus",
      };

      it("reaches the franchisee by email and in-app, plus admins in-app", () => {
        const entry =
          NOTIFICATION_CATALOG[NotificationType.AGREEMENT_RENEWAL_ISSUED];
        expect(entry.channels).toEqual({ inApp: true, email: true });
        expect(entry.recipients!(renewal)).toEqual([
          {
            audience: "user",
            recipientType: NotificationRecipientType.franchisee,
            recipientId: 9,
          },
          { audience: "all-admins" },
        ]);
      });

      it("tells the franchisee to sign and pay, naming the scope", () => {
        const content = NOTIFICATION_CATALOG[
          NotificationType.AGREEMENT_RENEWAL_ISSUED
        ].build!(renewal, NotificationRecipientType.franchisee);
        expect(content.title).toBe("Your renewal is ready to sign");
        expect(content.body).toContain("Alpha Centre — Junior Abacus");
        expect(content.body).not.toContain(FRANCHISE_UUID);
        expect(content.action).toEqual({
          label: "Review renewal",
          href: "/franchisee/agreement",
        });
      });

      it("mails the franchisee with the sign-then-pay steps", () => {
        const mails = NOTIFICATION_CATALOG[
          NotificationType.AGREEMENT_RENEWAL_ISSUED
        ].buildEmail!(renewal, CTX);
        expect(mails).toHaveLength(1);
        expect(mails[0].recipient).toEqual({ franchiseeId: 9 });
        expect(mails[0].subject).toBe("Your renewal agreement is ready to sign");
        expect(mails[0].html).toContain("Alpha Centre — Junior Abacus");
        expect(mails[0].html).toContain("sign");
        expect(mails[0].html).toContain(CTX.loginUrl);
        expect(mails[0].html).not.toContain(FRANCHISE_UUID);
      });
    });

    /**
     * The regression lock for the outbox Date hazard: the inline dispatch path
     * delivers the caller's original object (real Dates) while the relay
     * redelivers the JSONB copy (ISO strings). Both must render identically, or
     * the retry throws inside buildEmail — outside the dispatcher's per-message
     * try/catch — and the mail is silently lost.
     */
    describe("string-vs-Date payload parity", () => {
      it("AGREEMENT_EXPIRING_SOON renders the same for both shapes", () => {
        const entry =
          NOTIFICATION_CATALOG[NotificationType.AGREEMENT_EXPIRING_SOON];
        const asString = entry.buildEmail!(soonEvent(), CTX)[0].html;
        const asDate = entry.buildEmail!(
          soonEvent({ expiresAt: new Date(EXPIRES) }),
          CTX,
        )[0].html;
        expect(asString).toBe(asDate);
      });

      it("INSTALLMENT_OVERDUE survives a rehydrated string dueAt", () => {
        const entry = NOTIFICATION_CATALOG[NotificationType.INSTALLMENT_OVERDUE];
        const payload = (dueAt: string | Date) => ({
          franchiseeId: 9,
          franchiseId: "FR-1",
          label: "Installment 2",
          daysPastDue: 4,
          dueAt,
        });
        // Before the fix this threw: dueAt.toLocaleDateString is not a function.
        const asString = entry.buildEmail!(payload(EXPIRES), CTX)[0].html;
        const asDate = entry.buildEmail!(payload(new Date(EXPIRES)), CTX)[0].html;
        expect(asString).toBe(asDate);
        expect(asString).toMatch(SEP_30_2026);
      });
    });
  });

  describe("student lifecycle digests", () => {
    const CTX = { loginUrl: "http://portal", ciLoginUrl: "http://ci" };
    const student = (id: number, name: string, daysRemaining = 7) => ({
      studentId: id,
      name,
      rollNo: `R-${id}`,
      levelName: "Level 3",
      deadline: "2026-09-30",
      daysRemaining,
    });
    const digestEvent = (students: unknown[], overrides = {}) => ({
      franchiseId: "FR-1",
      franchiseeId: 9,
      franchiseName: "Alpha Centre",
      threshold: 7,
      runDate: "2026-09-23",
      students,
      ...overrides,
    });

    it("addresses the franchisee only — never fans out to admins", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.STUDENTS_EXPIRING_SOON];
      expect(entry.recipients!(digestEvent([student(1, "Aarav")]))).toEqual([
        {
          audience: "user",
          recipientType: NotificationRecipientType.franchisee,
          recipientId: 9,
        },
      ]);
    });

    it("counts students and links to the franchisee roster", () => {
      const content = NOTIFICATION_CATALOG[
        NotificationType.STUDENTS_EXPIRING_SOON
      ].build!(
        digestEvent([
          student(1, "Aarav"),
          student(2, "Diya"),
          student(3, "Kabir"),
          student(4, "Meera"),
        ]),
      );
      expect(content.title).toBe(
        "4 students approaching their certificate deadline",
      );
      expect(content.body).toContain("Aarav, Diya, Kabir and 1 more");
      expect(content.action).toEqual({
        label: "View students",
        href: "/franchisee/students",
      });
      expect(content.metadata?.studentIds).toEqual([1, 2, 3, 4]);
    });

    it("uses singular copy for a single student", () => {
      const content = NOTIFICATION_CATALOG[
        NotificationType.STUDENTS_EXPIRING_SOON
      ].build!(digestEvent([student(1, "Aarav")]));
      expect(content.title).toBe(
        "A student is approaching their certificate deadline",
      );
    });

    it("lists every student with a formatted deadline in ONE email", () => {
      const mails = NOTIFICATION_CATALOG[
        NotificationType.STUDENTS_EXPIRING_SOON
      ].buildEmail!(digestEvent([student(1, "Aarav"), student(2, "Diya")]), CTX);

      expect(mails).toHaveLength(1);
      expect(mails[0].recipient).toEqual({ franchiseeId: 9 });
      expect(mails[0].subject).toBe(
        "2 students approaching their certificate deadline",
      );
      expect(mails[0].html).toContain("Aarav");
      expect(mails[0].html).toContain("Diya");
      expect(mails[0].html).toMatch(SEP_30_2026);
      expect(mails[0].html).toContain("Alpha Centre");
    });

    it("names the student in a single-student subject", () => {
      const mails = NOTIFICATION_CATALOG[
        NotificationType.STUDENTS_EXPIRING_SOON
      ].buildEmail!(digestEvent([student(1, "Aarav")]), CTX);
      expect(mails[0].subject).toBe("Certificate deadline approaching - Aarav");
    });

    it("renders overdue rows in the invalidation digest", () => {
      const mails = NOTIFICATION_CATALOG[
        NotificationType.STUDENTS_INVALIDATED
      ].buildEmail!(
        digestEvent([student(1, "Aarav", -12)], {
          reason: "CERTIFICATE_NOT_ISSUED_AFTER_LEVEL_DURATION_GRACE",
        }),
        CTX,
      );
      expect(mails[0].subject).toBe(
        "Aarav deactivated - certificate deadline missed",
      );
      expect(mails[0].html).toContain("(overdue)");
    });

    it("never emits an email for an empty digest", () => {
      expect(
        NOTIFICATION_CATALOG[NotificationType.STUDENTS_EXPIRING_SOON].buildEmail!(
          digestEvent([]),
          CTX,
        ),
      ).toEqual([]);
      expect(
        NOTIFICATION_CATALOG[NotificationType.STUDENTS_INVALIDATED].buildEmail!(
          digestEvent([]),
          CTX,
        ),
      ).toEqual([]);
    });
  });
});
