import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
}));

vi.mock("nodemailer", () => ({ createTransport: mocks.createTransport }));

describe("password setup email", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("SMTP_HOST", "smtp.example.test");
    vi.stubEnv("SMTP_PORT", "587");
    vi.stubEnv("SMTP_USER", "pantry");
    vi.stubEnv("SMTP_PASSWORD", "smtp-password");
    vi.stubEnv("SMTP_FROM_EMAIL", "Pantry <noreply@example.test>");
    vi.stubEnv("DEV_PUBLIC_APP_URL", "https://example.test");
    mocks.createTransport.mockReset().mockReturnValue({ sendMail: mocks.sendMail });
    mocks.sendMail.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sends the one-time setup message using the configured SMTP transport", async () => {
    const { sendPasswordSetupEmail } =
      await import("@thecaringplace/open-pantry-portal-api/mail/password-setup.js");

    await sendPasswordSetupEmail("volunteer@example.test", "one-time-token");

    assert.deepEqual(mocks.createTransport.mock.calls[0]?.[0], {
      host: "smtp.example.test",
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: "pantry", pass: "smtp-password" },
    });
    assert.deepEqual(mocks.sendMail.mock.calls[0]?.[0], {
      from: "Pantry <noreply@example.test>",
      to: "volunteer@example.test",
      subject: "Set your Open Pantry account password",
      text: "An account has been created for you. Set your password using this one-time link:\n\nhttps://example.test/portal/set-password?token=one-time-token\n\nThe link expires in one hour. If you weren't expecting this message, you can ignore it.",
    });
  });
});
