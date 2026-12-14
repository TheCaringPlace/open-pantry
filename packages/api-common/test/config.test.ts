import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { parseConfig } from "@thecaringplace/open-pantry-api-common/config.js";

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

  it("requires a production authentication secret of at least 32 characters", () => {
    assert.throws(
      () => parseConfig({ NODE_ENV: "production", BETTER_AUTH_SECRET: "short" }),
      /32 characters/,
    );
  });

  it("requires the dedicated tracker secret without requiring the Better Auth secret", () => {
    const trackerConfig = parseConfig({
      NODE_ENV: "production",
      SERVICE_ROLE: "tracker",
      TIME_TRACKER_TOKEN_SECRET: "t".repeat(32),
    });

    assert.equal(trackerConfig.betterAuthSecret, undefined);
    assert.equal(trackerConfig.timeTrackerTokenSecret, "t".repeat(32));
    assert.equal(trackerConfig.badgeEncryptionKey, undefined);
    assert.throws(
      () => parseConfig({ NODE_ENV: "production", SERVICE_ROLE: "tracker" }),
      /TIME_TRACKER_TOKEN_SECRET/,
    );
  });

  it("requires the Portal secrets and only the auth secret for initialization", () => {
    assert.throws(
      () =>
        parseConfig({
          NODE_ENV: "production",
          SERVICE_ROLE: "portal",
          BETTER_AUTH_SECRET: "a".repeat(32),
        }),
      /TIME_TRACKER_TOKEN_SECRET/,
    );
    assert.throws(
      () => parseConfig({ NODE_ENV: "production", SERVICE_ROLE: "portal" }),
      /BETTER_AUTH_SECRET/,
    );

    const portalEnvironment = {
      NODE_ENV: "production",
      SERVICE_ROLE: "portal",
      BETTER_AUTH_SECRET: "a".repeat(32),
      TIME_TRACKER_TOKEN_SECRET: "t".repeat(32),
    };
    assert.throws(() => parseConfig(portalEnvironment), /BADGE_ENCRYPTION_KEY/);
    assert.throws(
      () => parseConfig({ ...portalEnvironment, BADGE_ENCRYPTION_KEY: "x".repeat(64) }),
      /BADGE_ENCRYPTION_KEY/,
    );
    const key = "ab".repeat(32);
    assert.equal(
      parseConfig({ ...portalEnvironment, BADGE_ENCRYPTION_KEY: key }).badgeEncryptionKey,
      key,
    );

    const initConfig = parseConfig({
      NODE_ENV: "production",
      SERVICE_ROLE: "init",
      BETTER_AUTH_SECRET: "a".repeat(32),
    });
    assert.equal(initConfig.timeTrackerTokenSecret, undefined);
  });
});
