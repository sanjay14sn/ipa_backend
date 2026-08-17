import { MailService } from "@infra/mail/mail.service";

/**
 * BCC routing at the transport layer: a caller-supplied list (the dispatcher's
 * category inboxes) wins over the legacy archive copy; both skip the recipient
 * so a copy never duplicates the primary send.
 */
const sendMock = jest.fn();
jest.mock("resend", () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: { send: (...args: unknown[]) => sendMock(...args) },
  })),
}));

function makeService(env: Record<string, string | undefined> = {}) {
  const values: Record<string, string | undefined> = {
    RESEND_API_KEY: "key",
    MAIL_FROM: "noreply@example.com",
    ...env,
  };
  const config = { get: jest.fn((key: string) => values[key]) };
  return new MailService(config as any);
}

describe("MailService — category BCC", () => {
  beforeEach(() => {
    sendMock.mockReset();
    sendMock.mockResolvedValue({ data: { id: "mail_1" }, error: null });
  });

  it("passes a normalized caller list: trimmed, deduped, recipient removed", async () => {
    const service = makeService();
    await service.sendMail("owner@example.com", "s", "<p>b</p>", {
      bcc: [
        " act@x.com ",
        "accounts@x.com",
        "ACT@X.COM",
        "Owner@Example.com",
        "",
      ],
    });
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0][0].bcc).toEqual([
      "act@x.com",
      "accounts@x.com",
    ]);
  });

  it("sends without any bcc when the caller list normalizes to empty (category disabled)", async () => {
    const service = makeService();
    await service.sendMail("owner@example.com", "s", "<p>b</p>", { bcc: [] });
    expect(sendMock.mock.calls[0][0]).not.toHaveProperty("bcc");
  });

  it("falls back to the archive copy when no list is supplied (non-catalog callers)", async () => {
    const service = makeService();
    await service.sendMail("owner@example.com", "s", "<p>b</p>");
    expect(sendMock.mock.calls[0][0].bcc).toBe("contact@playabacusindia.com");
  });

  it("skips the archive fallback when the archive IS the recipient", async () => {
    const service = makeService();
    await service.sendMail("contact@playabacusindia.com", "s", "<p>b</p>");
    expect(sendMock.mock.calls[0][0]).not.toHaveProperty("bcc");
  });
});
