import { betterAuth, type Auth, type BetterAuthOptions } from "better-auth";
import { admin } from "better-auth/plugins/admin";
import type { Pool } from "pg";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";

type PasswordSetupEmailSender = (to: string, token: string) => Promise<void>;

function getAuthOptions(database: Pool, sendPasswordSetupEmail?: PasswordSetupEmailSender) {
  const trustedOrigins = new Set([new URL(config.publicAppUrl).origin]);
  if (!config.isProduction) {
    for (const origin of config.devTrustedOrigins) {
      trustedOrigins.add(origin);
    }
  }

  return {
    appName: "Pantry Manager",
    baseURL: config.publicAppUrl,
    basePath: "/api/auth",
    secret: config.betterAuthSecret ?? "local-development-only-secret-change-before-deploy",
    database,
    trustedOrigins: [...trustedOrigins],
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      autoSignIn: false,
      ...(sendPasswordSetupEmail
        ? {
            sendResetPassword: async ({
              user,
              token,
            }: {
              user: { email: string };
              token: string;
            }) => {
              await sendPasswordSetupEmail(user.email, token);
            },
          }
        : {}),
    },
    session: {
      expiresIn: 60 * 60 * 12,
      updateAge: 60 * 60,
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: !config.disableRateLimiting,
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
      },
    },
    advanced: {
      useSecureCookies: config.isProduction,
      cookiePrefix: "pantry",
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: config.isProduction,
      },
    },
    plugins: [admin({ defaultRole: "user", adminRoles: ["admin"] })],
  } satisfies BetterAuthOptions;
}

export function createPantryAuth(
  database: Pool,
  sendPasswordSetupEmail?: PasswordSetupEmailSender,
): Auth<ReturnType<typeof getAuthOptions>> {
  return betterAuth(getAuthOptions(database, sendPasswordSetupEmail));
}

export type PantryAuth = Auth<ReturnType<typeof getAuthOptions>>;
