import { fromNodeHeaders } from "better-auth/node";
import type { FastifyReply, FastifyRequest } from "fastify";
import {
  brandingSchema,
  allAccessPermissions,
  problemDetailsSchema,
  roleAccessSettingsSchema,
  sessionSchema,
  type AccessPermission,
  type RecentItemType,
  type RoleAccessSettings,
  type User,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { Pool } from "pg";
import type { PantryAuth } from "./auth.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import type { SettingsStore } from "../settings/settings-store.js";
import { registerIncomeBandRoutes } from "../settings/income-band-routes.js";
import { registerConfigurationRoutes } from "../settings/configuration-routes.js";
import { registerPersonalAccessTokenRoutes } from "./personal-access-token-routes.js";
import { createHash } from "crypto";
import { hasResourceAccess } from "./resource-access.js";

export interface AuthenticatedContext {
  user: Pick<User, "id" | "name" | "email" | "emailVerified" | "role" | "colorMode">;
  roles: string[];
  access: AccessPermission[];
}

declare module "fastify" {
  interface FastifyRequest {
    pantryAuthContext: AuthenticatedContext | null;
  }
}

async function authenticatedContext(
  auth: PantryAuth,
  pool: Pool,
  settings: SettingsStore,
  request: FastifyRequest,
  allowPersonalAccessToken = true,
): Promise<AuthenticatedContext | undefined> {
  const authorization = request.headers.authorization;
  if (authorization !== undefined && allowPersonalAccessToken) {
    const bearer = /^Bearer\s+(\S+)$/i.exec(authorization);
    if (!bearer || !bearer[1]?.startsWith("pat_")) {
      return undefined;
    }
    const tokenHash = createHash("sha256").update(bearer[1]).digest("hex");
    const result = await pool.query<{
      tokenId: string;
      id: string;
      name: string;
      email: string;
      role: string | null;
      colorMode: "system" | "light" | "dark" | null;
      emailVerified: boolean;
      banned: boolean;
      banExpires: string | null;
    }>(
      `select token.id as "tokenId", account.id, account.name, account.email, account.role,
              account."colorMode", account."emailVerified", coalesce(account.banned, false) as banned,
              account."banExpires" as "banExpires"
       from "personalAccessTokens" as token
       inner join "user" as account on account.id = token."userId"
       where token."tokenHash" = $1
         and token."revokedAt" is null
         and token."expiresAt" > now()
         and coalesce(account.status, 'active') = 'active'
         and (coalesce(account.banned, false) = false or
              (account."banExpires" is not null and account."banExpires" <= now()))`,
      [tokenHash],
    );
    const tokenAccount = result.rows[0];
    if (!tokenAccount) {
      return undefined;
    }
    if (tokenAccount.banned) {
      await pool.query(
        `update "user"
         set banned = false, "banReason" = null, "banExpires" = null, "updatedAt" = now()
         where id = $1 and banned = true and "banExpires" <= now()`,
        [tokenAccount.id],
      );
    }
    await pool.query(
      `update "personalAccessTokens"
       set "lastUsedAt" = now()
       where id = $1
         and ("lastUsedAt" is null or "lastUsedAt" < now() - interval '5 minutes')`,
      [tokenAccount.tokenId],
    );
    const role = tokenAccount.role ?? "user";
    const access = permissionsForRole(await settings.readRoleAccess(), role);
    return {
      user: {
        id: tokenAccount.id,
        name: tokenAccount.name,
        email: tokenAccount.email,
        emailVerified: tokenAccount.emailVerified,
        role,
        colorMode: tokenAccount.colorMode ?? "system",
      },
      roles: [role],
      access,
    };
  }
  const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
  if (!session) {
    return undefined;
  }
  const record = await pool.query<{
    role: string | null;
    colorMode: "system" | "light" | "dark" | null;
    emailVerified: boolean;
    status: string | null;
  }>('SELECT role, "colorMode", "emailVerified", status FROM "user" WHERE id = $1', [
    session.user.id,
  ]);
  const account = record.rows[0];
  if (!account || account.status === "inactive" || account.status === "suspended") {
    return undefined;
  }
  const role = account.role ?? "user";
  const roles = [role];
  const roleAccess = await settings.readRoleAccess();
  const access = permissionsForRole(roleAccess, role);
  return {
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      emailVerified: account.emailVerified ?? session.user.emailVerified,
      role,
      colorMode: account.colorMode ?? "system",
    },
    roles,
    access,
  };
}

export function permissionsForRole(
  configuration: RoleAccessSettings,
  roleId: string,
): AccessPermission[] {
  if (roleId === "admin") {
    return [...allAccessPermissions];
  }
  return configuration.roles.find((role) => role.id === roleId)?.permissions ?? [];
}

export function accessPreHandler(
  auth: PantryAuth,
  pool: Pool,
  settings: SettingsStore,
  permission: AccessPermission | AccessPermission[],
) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const context = await authenticatedContext(auth, pool, settings, request);
    if (!context) {
      sendProblem(reply, 401, "Sign-in is required.");
      return;
    }
    const required = Array.isArray(permission) ? permission : [permission];
    const hasPermission =
      context.roles.includes("admin") ||
      required.some(
        (item) =>
          context.access.includes(item) ||
          (item === "readContent" && context.access.includes("writeContent")),
      );
    if (!hasPermission) {
      sendProblem(reply, 403, "Your account does not have permission to perform this action.");
      return;
    }
    request.pantryAuthContext = context;
  };
}

export function resourceAccessPreHandler(
  auth: PantryAuth,
  pool: Pool,
  settings: SettingsStore,
  type: RecentItemType,
) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const context = await authenticatedContext(auth, pool, settings, request);
    if (!context) {
      sendProblem(reply, 401, "Sign-in is required.");
      return;
    }
    if (!hasResourceAccess(context.access, type, request.method)) {
      sendProblem(reply, 403, "Your account does not have permission to perform this action.");
      return;
    }
    request.pantryAuthContext = context;
  };
}

export function allAccessPreHandler(
  auth: PantryAuth,
  pool: Pool,
  settings: SettingsStore,
  permissions: AccessPermission[],
) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const context = await authenticatedContext(auth, pool, settings, request);
    if (!context) {
      sendProblem(reply, 401, "Sign-in is required.");
      return;
    }
    if (
      !context.roles.includes("admin") &&
      !permissions.every((permission) => context.access.includes(permission))
    ) {
      sendProblem(reply, 403, "Your account does not have permission to perform this action.");
      return;
    }
    request.pantryAuthContext = context;
  };
}

export function administratorPreHandler(auth: PantryAuth, pool: Pool, settings: SettingsStore) {
  return accessPreHandler(auth, pool, settings, "manageSettings");
}

export function contentAccessPreHandler(auth: PantryAuth, pool: Pool, settings: SettingsStore) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const permission: AccessPermission = request.method === "GET" ? "readContent" : "writeContent";
    await accessPreHandler(auth, pool, settings, permission)(request, reply);
  };
}

export function operationsAccessPreHandler(auth: PantryAuth, pool: Pool, settings: SettingsStore) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const permission: AccessPermission | AccessPermission[] =
      request.method === "GET" ? ["readContent", "manageOperations"] : "manageOperations";
    await accessPreHandler(auth, pool, settings, permission)(request, reply);
  };
}

export function fundraisingAccessPreHandler(auth: PantryAuth, pool: Pool, settings: SettingsStore) {
  return accessPreHandler(auth, pool, settings, "manageFundraising");
}

export function authenticatedPreHandler(auth: PantryAuth, pool: Pool, settings: SettingsStore) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const context = await authenticatedContext(auth, pool, settings, request);
    if (!context) {
      sendProblem(reply, 401, "Sign-in is required.");
      return;
    }
    request.pantryAuthContext = context;
  };
}

function sessionAuthenticatedPreHandler(auth: PantryAuth, pool: Pool, settings: SettingsStore) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const context = await authenticatedContext(auth, pool, settings, request, false);
    if (!context) {
      sendProblem(reply, 401, "Sign-in is required.");
      return;
    }
    request.pantryAuthContext = context;
  };
}

async function handleBetterAuth(auth: PantryAuth, request: FastifyRequest, reply: FastifyReply) {
  const headers = fromNodeHeaders(request.headers);
  const body = request.method === "GET" || request.method === "HEAD" ? undefined : request.body;
  const response = await auth.handler(
    new Request(new URL(request.url, `${request.protocol}://${request.headers.host}`), {
      method: request.method,
      headers,
      ...(body === undefined
        ? {}
        : {
            body: typeof body === "string" ? body : JSON.stringify(body),
          }),
    }),
  );
  reply.code(response.status);
  for (const [name, value] of response.headers) {
    if (name.toLowerCase() !== "set-cookie") {
      reply.header(name, value);
    }
  }
  const cookies = response.headers.getSetCookie();
  if (cookies.length) {
    reply.header("set-cookie", cookies);
  }
  return reply.send(Buffer.from(await response.arrayBuffer()));
}

export function registerAuthManagementRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const pool = persistence?.pool;
  app.get(
    "/me",
    { schema: { tags: ["identity"], response: { 200: sessionSchema } } },
    async (request) => {
      if (!auth || !pool) {
        return { authenticated: false as const };
      }
      const context = await authenticatedContext(auth, pool, settings, request);
      if (!context) {
        return { authenticated: false as const };
      }
      return {
        authenticated: true as const,
        user: { ...context.user, access: context.access },
      };
    },
  );
  registerIncomeBandRoutes(app, auth, persistence, settings);
  registerConfigurationRoutes(app, auth, persistence, settings);
  registerPersonalAccessTokenRoutes(
    app,
    persistence,
    sessionAuthenticatedPreHandler(auth, pool, settings),
  );
  app.get("/branding", { schema: { tags: ["branding"], response: { 200: brandingSchema } } }, () =>
    settings.readBranding(),
  );
  app.put(
    "/branding",
    {
      schema: {
        tags: ["branding"],
        body: brandingSchema,
        response: {
          200: brandingSchema,
          400: problemDetailsSchema,
          401: problemDetailsSchema,
          403: problemDetailsSchema,
          503: problemDetailsSchema,
        },
      },
      preHandler: administratorPreHandler(auth, pool, settings),
    },
    (request) => settings.writeBranding(request.body),
  );
  app.get(
    "/role-access",
    {
      schema: { tags: ["identity"], response: { 200: roleAccessSettingsSchema } },
      preHandler: accessPreHandler(auth, pool, settings, "manageUsers"),
    },
    () => settings.readRoleAccess(),
  );
  app.put(
    "/role-access",
    {
      schema: {
        tags: ["identity"],
        body: roleAccessSettingsSchema,
        response: {
          200: roleAccessSettingsSchema,
          400: problemDetailsSchema,
          401: problemDetailsSchema,
          403: problemDetailsSchema,
        },
      },
      preHandler: accessPreHandler(auth, pool, settings, "manageUsers"),
    },
    (request) => settings.writeRoleAccess(request.body),
  );
}

export async function registerAuthRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
): Promise<void> {
  app.route({
    method: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    url: "/*",
    schema: { hide: true },
    handler: async (request, reply) => handleBetterAuth(auth, request, reply),
  });
}
