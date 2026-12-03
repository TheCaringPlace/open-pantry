import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { parseConfig } from "../src/config.js";

describe("environment configuration", () => {
  it("provides development defaults and normalizes a Compose database URL for host development", () => {
    const config = parseConfig({
      DATABASE_URL: "postgres://pantry:secret@postgres:5432/pantry",
    });

    assert.equal(config.nodeEnv, "development");
    assert.equal(config.port, 3000);
    assert.equal(config.smtp.port, 587);
    assert.equal(config.smtp.secure, false);
    assert.equal(config.smtp.requireTls, true);
    assert.equal(config.databaseUrl, "postgres://pantry:secret@127.0.0.1:5433/pantry");
  });

  it("requires paired SMTP settings when email configuration is partially supplied", () => {
    assert.throws(() => parseConfig({ SMTP_HOST: "smtp.example.test" }), /SMTP_FROM_EMAIL/);
    assert.throws(
      () =>
        parseConfig({
          SMTP_HOST: "smtp.example.test",
          SMTP_FROM_EMAIL: "mail@example.test",
          SMTP_USER: "pantry",
        }),
      /SMTP_PASSWORD/,
    );
  });

  it("requires a production authentication secret of at least 32 characters", () => {
    assert.throws(
      () => parseConfig({ NODE_ENV: "production", BETTER_AUTH_SECRET: "short" }),
      /32 characters/,
    );
  });
});
