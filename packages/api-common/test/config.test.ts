import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { parseConfig, requireSecret } from "@thecaringplace/open-pantry-api-common/config.js";

describe("environment configuration", () => {
  it("provides development defaults and normalizes a Compose database URL for host development", () => {
    const config = parseConfig({
      DATABASE_URL: "postgres://pantry:secret@postgres:5432/pantry",
    });

    assert.equal(config.nodeEnv, "development");
    assert.equal(config.port, 3000);
    assert.equal(config.disableRateLimiting, false);
    assert.equal(config.smtp.port, 587);
    assert.equal(config.smtp.secure, false);
    assert.equal(config.smtp.requireTls, true);
    assert.equal(config.databaseUrl, "postgres://pantry:secret@127.0.0.1:5433/pantry");
  });

  it("normalizes a Compose report database URL for host development", () => {
    const config = parseConfig({
      DATABASE_URL: "postgres://pantry:secret@postgres:5432/pantry",
      REPORT_DATABASE_URL: "postgres://reports:secret@postgres:5432/pantry",
    });

    assert.equal(config.reportDatabaseUrl, "postgres://reports:secret@127.0.0.1:5433/pantry");
  });

  it("allows API rate limiting to be disabled with an environment variable", () => {
    const config = parseConfig({ DISABLE_RATE_LIMITING: "true" });

    assert.equal(config.disableRateLimiting, true);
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

  it("passes secret values through unvalidated so route-registration tooling runs without secrets", () => {
    const trackerConfig = parseConfig({
      NODE_ENV: "production",
      SERVICE_ROLE: "tracker",
      TIME_TRACKER_TOKEN_SECRET: "t".repeat(32),
    });

    assert.equal(trackerConfig.betterAuthSecret, undefined);
    assert.equal(trackerConfig.timeTrackerTokenSecret, "t".repeat(32));
    const key = "ab".repeat(32);
    assert.equal(
      parseConfig({
        NODE_ENV: "production",
        SERVICE_ROLE: "portal",
        REPORT_DATABASE_URL: "postgres://reports:secret@127.0.0.1:5432/pantry",
        BADGE_ENCRYPTION_KEY: key,
      }).betterAuthSecret,
      undefined,
    );
    assert.equal(
      parseConfig({
        NODE_ENV: "production",
        SERVICE_ROLE: "tracker",
        BADGE_ENCRYPTION_KEY: key,
      }).badgeEncryptionKey,
      key,
    );
  });

  it("requires a dedicated report database URL for the production portal role", () => {
    assert.throws(
      () => parseConfig({ NODE_ENV: "production", SERVICE_ROLE: "portal" }),
      /REPORT_DATABASE_URL/,
    );
    parseConfig({
      NODE_ENV: "production",
      SERVICE_ROLE: "tracker",
      REPORT_DATABASE_URL: "postgres://reports:secret@127.0.0.1:5432/pantry",
    });
    assert.equal(
      parseConfig({
        NODE_ENV: "production",
        SERVICE_ROLE: "portal",
        REPORT_DATABASE_URL: "postgres://reports:secret@127.0.0.1:5432/pantry",
        BADGE_ENCRYPTION_KEY: "ab".repeat(32),
      }).reportDatabaseUrl,
      "postgres://reports:secret@127.0.0.1:5432/pantry",
    );
  });

  it("parses trusted proxies into an address list", () => {
    const config = parseConfig({ TRUSTED_PROXIES: " 127.0.0.1 , ::1 " });

    assert.deepEqual(config.trustedProxies, ["127.0.0.1", "::1"]);
    assert.deepEqual(parseConfig({}).trustedProxies, []);
  });

  describe("requireSecret", () => {
    it("rejects missing values", () => {
      assert.throws(() => requireSecret(undefined, "EXAMPLE_SECRET"), /EXAMPLE_SECRET/);
    });

    it("rejects values shorter than 32 characters", () => {
      assert.throws(() => requireSecret("short", "EXAMPLE_SECRET"), /32 characters/);
    });

    it("accepts values of at least 32 characters", () => {
      const value = "a".repeat(32);
      assert.equal(requireSecret(value, "EXAMPLE_SECRET"), value);
    });
  });
});
