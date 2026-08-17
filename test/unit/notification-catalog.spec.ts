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
      expect(entry.channels).toEqual({ inApp: true, email: true });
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

/** The 2026-08 alert-routing release: category BCC tags + transactional mails. */
describe("alert-routing release — categories and transactional mails", () => {
  const CTX = { loginUrl: "http://portal", ciLoginUrl: "http://ci" };

  describe("emailCategory routing table", () => {
    it("every email-enabled entry carries a category", () => {
      for (const type of Object.values(NotificationType)) {
        const entry = NOTIFICATION_CATALOG[type];
        if (entry.channels.email) {
          expect(["partners", "certificates", "payments"]).toContain(
            entry.emailCategory,
          );
        }
      }
    });

    it.each([
      [NotificationType.FRANCHISE_APPLICATION_SUBMITTED, "partners"],
      [NotificationType.CI_CREDENTIALS_ISSUED, "partners"],
      [NotificationType.AGREEMENT_EXPIRING_SOON, "partners"],
      [NotificationType.TRAINING_SESSION_ASSIGNED, "partners"],
      [NotificationType.STUDENTS_EXPIRING_SOON, "partners"],
      [NotificationType.CERTIFICATE_ISSUED, "certificates"],
      [NotificationType.CERTIFICATE_REQUESTED, "certificates"],
      [NotificationType.ID_CARD_REQUESTED, "certificates"],
      [NotificationType.ORDER_PLACED, "certificates"],
      [NotificationType.ORDER_PAID, "payments"],
      [NotificationType.PAYMENT_RECEIVED, "payments"],
      [NotificationType.RECEIVABLE_ITEM_PAID, "payments"],
      [NotificationType.INSTALLMENT_OVERDUE, "payments"],
    ] as const)("%s → %s", (type, category) => {
      expect(NOTIFICATION_CATALOG[type].emailCategory).toBe(category);
    });
  });

  describe("ORDER_PLACED", () => {
    const event = (over: Record<string, unknown> = {}) => ({
      orderId: 99,
      referenceId: "ORD-123",
      orderType: "STUDENT_LEVEL_REQUEST",
      franchiseId: "FR-1",
      franchiseName: "Alpha Centre",
      franchiseeId: 5,
      placedAt: "2026-09-30T10:00:00.000Z",
      paymentStatus: "PENDING",
      subtotalAmount: 900,
      gstAmount: 100,
      totalAmount: 1000,
      isGstInclusive: false,
      items: [
        { name: "Level 2 — Asha", quantity: 1, unitPrice: null, totalPrice: 1000 },
        { name: "Workbook", quantity: 2, unitPrice: null, totalPrice: null },
      ],
      ...over,
    });

    it("notifies the franchisee and all admins in-app", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.ORDER_PLACED];
      const targets = entry.recipients!(event()) as InAppTarget[];
      expect(targets).toEqual([
        {
          audience: "user",
          recipientType: NotificationRecipientType.franchisee,
          recipientId: 5,
        },
        { audience: "all-admins" },
      ]);
      const admin = entry.build!(event(), NotificationRecipientType.admin);
      expect(admin.body).toContain("ORD-123");
      expect(admin.body).toContain("Alpha Centre");
      expect(admin.body).toContain("payment pending");
    });

    it("mails the franchisee an order confirmation with the line table and totals", () => {
      const [mail] = NOTIFICATION_CATALOG[NotificationType.ORDER_PLACED].buildEmail!(
        event(),
        CTX,
      );
      expect(mail.recipient).toEqual({ franchiseeId: 5 });
      expect(mail.subject).toBe("Order Confirmation - ORD-123");
      expect(mail.html).toContain("Level 2 — Asha");
      expect(mail.html).toContain("₹1,000.00");
      expect(mail.html).toContain("&ndash;"); // unpriced bundled line
      expect(mail.html).toContain("GST");
      expect(mail.html).toMatch(SEP_30_2026);
    });

    it("falls back to the order-type label when no display lines exist", () => {
      const [mail] = NOTIFICATION_CATALOG[NotificationType.ORDER_PLACED].buildEmail!(
        event({ items: [], orderType: "CI_TRAINING", paymentStatus: "FREE" }),
        CTX,
      );
      expect(mail.html).toContain("Course instructor training materials");
      expect(mail.html).toContain("No payment due");
    });

    it("renders identically for string and Date placedAt (relay parity)", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.ORDER_PLACED];
      const asString = entry.buildEmail!(event(), CTX)[0].html;
      const asDate = entry.buildEmail!(
        event({ placedAt: new Date("2026-09-30T10:00:00.000Z") }),
        CTX,
      )[0].html;
      expect(asString).toBe(asDate);
    });
  });

  describe("ORDER_PAID", () => {
    const event = (over: Record<string, unknown> = {}) => ({
      orderId: 99,
      referenceId: "ORD-123",
      franchiseId: "FR-1",
      franchiseName: "Alpha Centre",
      franchiseeId: 5,
      paymentId: 7,
      amount: 1000,
      currency: "INR",
      method: "upi",
      bank: null,
      wallet: null,
      vpa: "asha@okbank",
      razorpayPaymentId: "pay_ABC123",
      paidAt: "2026-09-30T10:00:00.000Z",
      ...over,
    });

    it("mails a receipt with amount, method, transaction id and order reference", () => {
      const [mail] = NOTIFICATION_CATALOG[NotificationType.ORDER_PAID].buildEmail!(
        event(),
        CTX,
      );
      expect(mail.recipient).toEqual({ franchiseeId: 5 });
      expect(mail.subject).toBe("Payment Received - ORD-123");
      expect(mail.html).toContain("₹1,000.00");
      expect(mail.html).toContain("UPI (asha@okbank)");
      expect(mail.html).toContain("pay_ABC123");
      expect(mail.html).toContain("ORD-123");
      expect(mail.html).toMatch(SEP_30_2026);
    });

    it("renders identically for string and Date paidAt (relay parity)", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.ORDER_PAID];
      const asString = entry.buildEmail!(event(), CTX)[0].html;
      const asDate = entry.buildEmail!(
        event({ paidAt: new Date("2026-09-30T10:00:00.000Z") }),
        CTX,
      )[0].html;
      expect(asString).toBe(asDate);
    });
  });

  describe("PAYMENT_RECEIVED", () => {
    const event = (over: Record<string, unknown> = {}) => ({
      paymentId: 7,
      franchiseeId: 5,
      paymentType: "FRANCHISE_FEE",
      payerType: "FRANCHISEE",
      courseInstructorId: null,
      amount: 25000,
      currency: "INR",
      method: "netbanking",
      bank: "HDFC",
      wallet: null,
      vpa: null,
      razorpayPaymentId: "pay_XYZ",
      paidAt: "2026-09-30T10:00:00.000Z",
      ...over,
    });

    it("mails the franchisee a typed receipt", () => {
      const [mail] = NOTIFICATION_CATALOG[
        NotificationType.PAYMENT_RECEIVED
      ].buildEmail!(event(), CTX);
      expect(mail.recipient).toEqual({ franchiseeId: 5 });
      expect(mail.subject).toBe("Payment Received - Franchise fee");
      expect(mail.html).toContain("₹25,000.00");
      expect(mail.html).toContain("Net Banking (HDFC)");
      expect(mail.html).toContain("pay_XYZ");
    });

    it("routes CI training-fee payments to the instructor with the CI portal link", () => {
      const ciEvent = event({
        payerType: "COURSE_INSTRUCTOR",
        courseInstructorId: 42,
        franchiseeId: null,
        paymentType: "CI_TRAINING_FEE",
      });
      const entry = NOTIFICATION_CATALOG[NotificationType.PAYMENT_RECEIVED];
      expect(entry.recipients!(ciEvent)).toEqual([
        {
          audience: "user",
          recipientType: NotificationRecipientType.courseInstructor,
          recipientId: 42,
        },
      ]);
      const [mail] = entry.buildEmail!(ciEvent, CTX);
      expect(mail.recipient).toEqual({ courseInstructorId: 42 });
      expect(mail.subject).toBe("Payment Received - Training fee");
      expect(mail.html).toContain("http://ci");
    });
  });

  describe("RECEIVABLE_ITEM_PAID", () => {
    const event = (over: Record<string, unknown> = {}) => ({
      planId: 1,
      receivableItemId: 2,
      agreementId: 3,
      agreementKind: "FRANCHISE",
      franchiseId: "FR-1",
      franchiseeId: 5,
      courseInstructorId: null,
      kind: "installment",
      settlement: "paid",
      paymentId: 7,
      sequenceNumber: 2,
      sortOrder: 2,
      metadata: null,
      settledAt: "2026-09-30T10:00:00.000Z",
      amount: 5000,
      label: "Installment 2",
      ...over,
    });

    it("mails an installment receipt with label and amount", () => {
      const [mail] = NOTIFICATION_CATALOG[
        NotificationType.RECEIVABLE_ITEM_PAID
      ].buildEmail!(event(), CTX);
      expect(mail.recipient).toEqual({ franchiseeId: 5 });
      expect(mail.subject).toBe("Payment Received - Installment 2");
      expect(mail.html).toContain("₹5,000.00");
      expect(mail.html).toMatch(SEP_30_2026);
    });

    it("emits no mail when there is no franchisee (CI receivables)", () => {
      expect(
        NOTIFICATION_CATALOG[NotificationType.RECEIVABLE_ITEM_PAID].buildEmail!(
          event({ franchiseeId: null }),
          CTX,
        ),
      ).toEqual([]);
    });
  });

  describe("CERTIFICATE_REQUESTED", () => {
    const event = (over: Record<string, unknown> = {}) => ({
      franchiseId: "FR-1",
      franchiseName: "Alpha Centre",
      franchiseeId: 5,
      requestedAt: "2026-09-30T10:00:00.000Z",
      totalStudents: 2,
      students: [
        { studentName: "Asha", rollNo: "R-1", levelName: "Level 2" },
        { studentName: "Vikram", rollNo: "R-2", levelName: "Level 3" },
      ],
      ...over,
    });

    it("notifies all admins in-app with the franchise name", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.CERTIFICATE_REQUESTED];
      expect(entry.recipients!(event())).toEqual([{ audience: "all-admins" }]);
      const content = entry.build!(event(), NotificationRecipientType.admin);
      expect(content.body).toContain("2 students");
      expect(content.body).toContain("Alpha Centre");
      expect(content.action?.href).toBe("/admin/students?tab=certificates");
    });

    it("mails the franchisee the student list", () => {
      const [mail] = NOTIFICATION_CATALOG[
        NotificationType.CERTIFICATE_REQUESTED
      ].buildEmail!(event(), CTX);
      expect(mail.recipient).toEqual({ franchiseeId: 5 });
      expect(mail.subject).toBe("Certificate Request Received - 2 students");
      expect(mail.html).toContain("Asha");
      expect(mail.html).toContain("(R-2)");
      expect(mail.html).toContain("Level 3");
      expect(mail.html).toMatch(SEP_30_2026);
    });

    it("renders identically for string and Date requestedAt (relay parity)", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.CERTIFICATE_REQUESTED];
      const asString = entry.buildEmail!(event(), CTX)[0].html;
      const asDate = entry.buildEmail!(
        event({ requestedAt: new Date("2026-09-30T10:00:00.000Z") }),
        CTX,
      )[0].html;
      expect(asString).toBe(asDate);
    });
  });

  describe("ID_CARD_REQUESTED", () => {
    const event = (over: Record<string, unknown> = {}) => ({
      studentId: 11,
      studentName: "Asha",
      rollNo: "R-1",
      franchiseId: "FR-1",
      franchiseName: "Alpha Centre",
      franchiseeId: 5,
      requestedAt: "2026-09-30T10:00:00.000Z",
      ...over,
    });

    it("notifies admins in-app and mails the franchisee the request details", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.ID_CARD_REQUESTED];
      expect(entry.recipients!(event())).toEqual([{ audience: "all-admins" }]);
      const content = entry.build!(event(), NotificationRecipientType.admin);
      expect(content.action?.href).toBe("/admin/students?tab=ids");

      const [mail] = entry.buildEmail!(event(), CTX);
      expect(mail.recipient).toEqual({ franchiseeId: 5 });
      expect(mail.subject).toBe("ID Card Request Received - Asha");
      expect(mail.html).toContain("R-1");
      expect(mail.html).toContain("Alpha Centre");
      expect(mail.html).toMatch(SEP_30_2026);
    });

    it("renders identically for string and Date requestedAt (relay parity)", () => {
      const entry = NOTIFICATION_CATALOG[NotificationType.ID_CARD_REQUESTED];
      const asString = entry.buildEmail!(event(), CTX)[0].html;
      const asDate = entry.buildEmail!(
        event({ requestedAt: new Date("2026-09-30T10:00:00.000Z") }),
        CTX,
      )[0].html;
      expect(asString).toBe(asDate);
    });
  });

  describe("TRAINING_SESSION_ASSIGNED email", () => {
    it("mails the instructor the session date via the CI portal link", () => {
      const [mail] = NOTIFICATION_CATALOG[
        NotificationType.TRAINING_SESSION_ASSIGNED
      ].buildEmail!(
        {
          instructorId: 42,
          trainingId: 7,
          trainingLevelId: 2,
          sessionId: 3,
          sessionDate: "2026-09-30",
          region: "South",
        },
        CTX,
      );
      expect(mail.recipient).toEqual({ courseInstructorId: 42 });
      expect(mail.subject).toMatch(/^Training Session Scheduled - 30 Sept? 2026$/);
      expect(mail.html).toContain("South");
      expect(mail.html).toContain("http://ci");
    });
  });
});
