import { Logger } from "@nestjs/common";
import { NotificationDispatchService } from "@communications/application/services/notification-dispatch.service";
import { NOTIFICATION_CATALOG } from "@communications/domain/notification-catalog";
import { NotificationType } from "@communications/domain/notification-types";

/**
 * The dispatcher resolves each catalog entry's emailCategory to a config-owned
 * inbox list and hands it to MailService as the bcc; an untagged entry falls
 * back to the partners list (the old catch-all archive behavior).
 */
const BCC = {
  "mail.bccPartners": ["contact@x.com"],
  "mail.bccCertificates": ["cert@x.com"],
  "mail.bccPayments": ["act@x.com", "accounts@x.com"],
} as Record<string, string[]>;

function makeService() {
  const notifications = {
    send: jest.fn().mockResolvedValue(undefined),
    sendToAllAdmins: jest.fn().mockResolvedValue(undefined),
  };
  const mail = { sendMail: jest.fn().mockResolvedValue(undefined) };
  const config = {
    get: jest.fn((key: string) => BCC[key] ?? "http://portal"),
  };
  const franchisees = {
    findById: jest.fn(async () => ({
      get: () => ({ email: "owner@example.com" }),
    })),
  };
  const courseInstructors = {
    findById: jest.fn(async (id: number) => ({ id, email: "ci@example.com" })),
  };
  const service = new NotificationDispatchService(
    notifications as any,
    mail as any,
    config as any,
    franchisees as any,
    courseInstructors as any,
  );
  return { service, mail };
}

const ORDER_PLACED_EVENT = {
  orderId: 99,
  referenceId: "ORD-1",
  orderType: "STUDENT_LEVEL_REQUEST",
  franchiseId: "FR-1",
  franchiseName: "Alpha",
  franchiseeId: 5,
  placedAt: "2026-09-30T10:00:00.000Z",
  paymentStatus: "PAID",
  subtotalAmount: 100,
  gstAmount: 0,
  totalAmount: 100,
  isGstInclusive: true,
  items: [],
};

describe("NotificationDispatchService — category → BCC routing", () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, "warn").mockImplementation();
    jest.spyOn(Logger.prototype, "error").mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  it("certificates category mails carry the cert inbox", async () => {
    const { service, mail } = makeService();
    await service.dispatch(NotificationType.ORDER_PLACED, ORDER_PLACED_EVENT);
    expect(mail.sendMail).toHaveBeenCalledTimes(1);
    expect(mail.sendMail.mock.calls[0][3]).toMatchObject({
      bcc: ["cert@x.com"],
    });
  });

  it("payments category mails carry both accounts inboxes", async () => {
    const { service, mail } = makeService();
    await service.dispatch(NotificationType.ORDER_PAID, {
      ...ORDER_PLACED_EVENT,
      paymentId: 7,
      amount: 100,
      currency: "INR",
      method: "upi",
      bank: null,
      wallet: null,
      vpa: "a@ok",
      razorpayPaymentId: "pay_1",
      paidAt: "2026-09-30T10:00:00.000Z",
    });
    expect(mail.sendMail.mock.calls[0][3]).toMatchObject({
      bcc: ["act@x.com", "accounts@x.com"],
    });
  });

  it("partners category mails carry the contact inbox", async () => {
    const { service, mail } = makeService();
    await service.dispatch(NotificationType.AGREEMENT_EXPIRED, {
      agreementId: 11,
      franchiseId: "FR-1",
      franchiseeId: 5,
    });
    expect(mail.sendMail.mock.calls[0][3]).toMatchObject({
      bcc: ["contact@x.com"],
    });
  });

  it("an untagged entry falls back to the partners inbox", async () => {
    const entry = NOTIFICATION_CATALOG[NotificationType.ORDER_PLACED];
    const original = entry.emailCategory;
    entry.emailCategory = undefined;
    try {
      const { service, mail } = makeService();
      await service.dispatch(NotificationType.ORDER_PLACED, ORDER_PLACED_EVENT);
      expect(mail.sendMail.mock.calls[0][3]).toMatchObject({
        bcc: ["contact@x.com"],
      });
    } finally {
      entry.emailCategory = original;
    }
  });

  it("a throwing email builder is contained and does not reach safeDispatch", async () => {
    const { service, mail } = makeService();
    // A null line makes orderLinesTable dereference `null.name` — exactly the
    // class of builder throw the containment exists for.
    await expect(
      service.dispatch(NotificationType.ORDER_PLACED, {
        ...ORDER_PLACED_EVENT,
        items: [null],
      }),
    ).resolves.toBeUndefined();
    expect(mail.sendMail).not.toHaveBeenCalled();
  });
});
