import { betterAuth, type BetterAuthOptions } from "better-auth";
import { admin } from "better-auth/plugins/admin";
import type { Pool } from "pg";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";
import { sendPasswordSetupEmail } from "../mail/password-setup.js";

function getAuthOptions(database: Pool) {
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
      sendResetPassword: async ({ user, token }: { user: { email: string }; token: string }) => {
        await sendPasswordSetupEmail(user.email, token);
      },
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

export const createPantryAuth = (database: Pool) => betterAuth(getAuthOptions(database));

export type PantryAuth = ReturnType<typeof createPantryAuth>;
