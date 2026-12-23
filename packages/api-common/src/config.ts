import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

const optionalTrimmedString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().optional(),
);

const optionalSecret = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().optional(),
);

const booleanString = z.enum(["true", "false"]).transform((value) => value === "true");

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    SERVICE_ROLE: z.enum(["portal", "tracker", "init", "worker"]).default("portal"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    CI: z.stringbool().default(false),
    DISABLE_RATE_LIMITING: z.stringbool().default(false),

    BETTER_AUTH_SECRET: optionalSecret,
    TIME_TRACKER_TOKEN_SECRET: optionalSecret,
    BADGE_ENCRYPTION_KEY: optionalSecret.pipe(z.hex().length(64).optional()),
    BOOTSTRAP_ADMIN_EMAIL: optionalTrimmedString,
    BOOTSTRAP_ADMIN_PASSWORD: optionalSecret,
    PUBLIC_APP_URL: optionalTrimmedString,
    DEV_PUBLIC_APP_URL: optionalTrimmedString,
    DATABASE_URL: optionalTrimmedString,
    DEV_DATABASE_URL: optionalTrimmedString,
    REPORT_DATABASE_URL: optionalTrimmedString,
    DEV_TRUSTED_ORIGINS: optionalTrimmedString,
    TRUSTED_PROXIES: optionalTrimmedString,
    SETTINGS_DIRECTORY: optionalTrimmedString,
    ATTACHMENTS_DIRECTORY: optionalTrimmedString,
    PORTAL_STATIC_DIRECTORY: optionalTrimmedString,
    TRACKER_STATIC_DIRECTORY: optionalTrimmedString,
    HUD_API_TOKEN: optionalTrimmedString,

    SMTP_HOST: optionalTrimmedString,
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_SECURE: booleanString.default(false),
    SMTP_REQUIRE_TLS: booleanString.default(true),
    SMTP_USER: optionalTrimmedString,
    SMTP_PASSWORD: optionalSecret,
    SMTP_FROM_EMAIL: optionalTrimmedString,
  })
  .superRefine((environment, context) => {
    // Signing secrets are validated where they are used (createPantryAuth, Time Tracker
    // tokens, server entry points) so that route-registration tooling can run without them.
    if (
      environment.NODE_ENV === "production" &&
      environment.SERVICE_ROLE === "portal" &&
      !environment.REPORT_DATABASE_URL
    ) {
      context.addIssue({
        code: "custom",
        path: ["REPORT_DATABASE_URL"],
        message: "is required in production so reports run under the dedicated read-only account",
      });
    }

    if (
      environment.NODE_ENV === "production" &&
      environment.SERVICE_ROLE === "portal" &&
      !environment.BADGE_ENCRYPTION_KEY
    ) {
      context.addIssue({
        code: "custom",
        path: ["BADGE_ENCRYPTION_KEY"],
        message: "is required in production for the Portal",
      });
    }

    const smtpConfigured = Boolean(
      environment.SMTP_HOST ||
      environment.SMTP_FROM_EMAIL ||
      environment.SMTP_USER ||
      environment.SMTP_PASSWORD,
    );
    if (smtpConfigured && (!environment.SMTP_HOST || !environment.SMTP_FROM_EMAIL)) {
      context.addIssue({
        code: "custom",
        path: [!environment.SMTP_HOST ? "SMTP_HOST" : "SMTP_FROM_EMAIL"],
        message: "SMTP_HOST and SMTP_FROM_EMAIL must both be configured to enable email",
      });
    }
    if (Boolean(environment.SMTP_USER) !== Boolean(environment.SMTP_PASSWORD)) {
      context.addIssue({
        code: "custom",
        path: [environment.SMTP_USER ? "SMTP_PASSWORD" : "SMTP_USER"],
        message: "SMTP_USER and SMTP_PASSWORD must be configured together",
      });
    }
  });

// Host-based development reaches the Compose PostgreSQL container on 127.0.0.1:5433.
function rewriteLocalDevUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.hostname === "postgres" && parsed.port === "5432") {
    parsed.hostname = "127.0.0.1";
    parsed.port = "5433";
    return parsed.toString();
  }
  return url;
}

export function parseConfig(input: NodeJS.ProcessEnv) {
  const environment = environmentSchema.parse(input);
  const isProduction = environment.NODE_ENV === "production";
  let databaseUrl = isProduction
    ? environment.DATABASE_URL
    : (environment.DEV_DATABASE_URL ?? environment.DATABASE_URL);

  if (!isProduction && !environment.DEV_DATABASE_URL && databaseUrl) {
    databaseUrl = rewriteLocalDevUrl(databaseUrl);
  }
  let reportDatabaseUrl = environment.REPORT_DATABASE_URL;
  if (!isProduction && !environment.DEV_DATABASE_URL && reportDatabaseUrl) {
    reportDatabaseUrl = rewriteLocalDevUrl(reportDatabaseUrl);
  }

  return {
    nodeEnv: environment.NODE_ENV,
    isProduction,
    serviceRole: environment.SERVICE_ROLE,
    ci: environment.CI,
    disableRateLimiting: environment.DISABLE_RATE_LIMITING,
    port: environment.PORT,
    logLevel: environment.LOG_LEVEL,
    betterAuthSecret: environment.BETTER_AUTH_SECRET,
    timeTrackerTokenSecret: environment.TIME_TRACKER_TOKEN_SECRET,
    badgeEncryptionKey: environment.BADGE_ENCRYPTION_KEY,
    hudApiToken: environment.HUD_API_TOKEN,
    bootstrapAdminEmail: environment.BOOTSTRAP_ADMIN_EMAIL,
    bootstrapAdminPassword: environment.BOOTSTRAP_ADMIN_PASSWORD,
    publicAppUrl: isProduction
      ? (environment.PUBLIC_APP_URL ?? "https://pantry.example.org")
      : (environment.DEV_PUBLIC_APP_URL ?? "http://localhost:5173"),
    databaseUrl,
    reportDatabaseUrl,
    devDatabaseUrl: environment.DEV_DATABASE_URL,
    devTrustedOrigins: (
      environment.DEV_TRUSTED_ORIGINS ?? "http://localhost:5173,http://localhost:5175"
    )
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    trustedProxies: (environment.TRUSTED_PROXIES ?? "")
      .split(",")
      .map((proxy) => proxy.trim())
      .filter(Boolean),
    legacySettingsDirectory: environment.SETTINGS_DIRECTORY,
    defaultLegacySettingsDirectory: isProduction
      ? undefined
      : resolve(workspaceRoot, ".local/settings"),
    attachmentsDirectory:
      environment.ATTACHMENTS_DIRECTORY ?? resolve(workspaceRoot, ".local/attachments"),
    portalStaticDirectory:
      environment.PORTAL_STATIC_DIRECTORY ?? resolve(workspaceRoot, "apps/portal/dist"),
    trackerStaticDirectory:
      environment.TRACKER_STATIC_DIRECTORY ?? resolve(workspaceRoot, "apps/time-tracker/dist"),
    smtp: {
      host: environment.SMTP_HOST,
      port: environment.SMTP_PORT,
      secure: environment.SMTP_SECURE,
      requireTls: environment.SMTP_REQUIRE_TLS,
      user: environment.SMTP_USER,
      password: environment.SMTP_PASSWORD,
      fromEmail: environment.SMTP_FROM_EMAIL,
    },
  };
}

// Signing secrets have no fallback values: any environment that uses them must configure a
// real secret, or the process fails fast at the point of use.
export function requireSecret(value: string | undefined, name: string): string {
  if (!value || value.length < 32) {
    throw new Error(
      `${name} must be set to a value of at least 32 characters. Run "pnpm secrets:init" to generate one.`,
    );
  }
  return value;
}

export type RuntimeConfig = ReturnType<typeof parseConfig>;

export const config = parseConfig(process.env);
