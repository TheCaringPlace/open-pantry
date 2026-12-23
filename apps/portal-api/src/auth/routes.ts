import { fromNodeHeaders } from "better-auth/node";
import type { FastifyReply, FastifyRequest } from "fastify";
import {
  brandingSchema,
  problemDetailsSchema,
  roleAccessSettingsSchema,
  sessionSchema,
  type AccessPermission,
  type RecentItemType,
  type User,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { registerIncomeBandRoutes } from "../settings/income-band-routes.js";
import { registerConfigurationRoutes } from "../settings/configuration-routes.js";
import { registerPersonalAccessTokenRoutes } from "./personal-access-token-routes.js";
import { createHash } from "crypto";
import { hasResourceAccess } from "./resource-access.js";
import { hasAllPermissions, hasAnyPermission, permissionsForRole } from "./permissions.js";
import type { PermissionContext } from "./permissions.js";

export interface AuthenticatedContext extends PermissionContext {
  user: Pick<User, "id" | "name" | "email" | "emailVerified" | "role" | "colorMode">;
}

declare module "fastify" {
  interface FastifyRequest {
    pantryAuthContext: AuthenticatedContext | null;
  }
}

async function authenticatedContext(
  auth: PantryAuth,
  persistence: Persistence,
  settings: Persistence["settingsRepository"],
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
    const tokenAccount =
      await persistence.personalAccessTokenRepository.findAccountByTokenHash(tokenHash);
    if (!tokenAccount) {
      return undefined;
    }
    if (tokenAccount.banned) {
      await persistence.userRepository.clearExpiredBan(tokenAccount.id);
    }
    await persistence.personalAccessTokenRepository.touch(tokenAccount.tokenId);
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
  const account = await persistence.userRepository.getAccount(session.user.id);
  if (
    !account ||
    account.status === "inactive" ||
    account.status === "suspended" ||
    account.status === "pending_invitation"
  ) {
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
      emailVerified: account.emailVerified,
      role,
      colorMode: account.colorMode ?? "system",
    },
    roles,
    access,
  };
}

export function accessPreHandler(
  auth: PantryAuth,
  persistence: Persistence,
  settings: Persistence["settingsRepository"],
  permission: AccessPermission | AccessPermission[],
) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const context = await authenticatedContext(auth, persistence, settings, request);
    if (!context) {
      sendProblem(reply, 401, "Sign-in is required.");
      return;
    }
    const required = Array.isArray(permission) ? permission : [permission];
    if (!hasAnyPermission(context, required)) {
      sendProblem(reply, 403, "Your account does not have permission to perform this action.");
      return;
    }
    request.pantryAuthContext = context;
  };
}

export function resourceAccessPreHandler(
  auth: PantryAuth,
  persistence: Persistence,
  settings: Persistence["settingsRepository"],
  type: RecentItemType,
) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const context = await authenticatedContext(auth, persistence, settings, request);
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
  persistence: Persistence,
  settings: Persistence["settingsRepository"],
  permissions: AccessPermission[],
) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const context = await authenticatedContext(auth, persistence, settings, request);
    if (!context) {
      sendProblem(reply, 401, "Sign-in is required.");
      return;
    }
    if (!hasAllPermissions(context, permissions)) {
      sendProblem(reply, 403, "Your account does not have permission to perform this action.");
      return;
    }
    request.pantryAuthContext = context;
  };
}

export function administratorPreHandler(
  auth: PantryAuth,
  persistence: Persistence,
  settings: Persistence["settingsRepository"],
) {
  return accessPreHandler(auth, persistence, settings, "manageSettings");
}

export function contentAccessPreHandler(
  auth: PantryAuth,
  persistence: Persistence,
  settings: Persistence["settingsRepository"],
) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const permission: AccessPermission = request.method === "GET" ? "readContent" : "writeContent";
    await accessPreHandler(auth, persistence, settings, permission)(request, reply);
  };
}

export function operationsAccessPreHandler(
  auth: PantryAuth,
  persistence: Persistence,
  settings: Persistence["settingsRepository"],
) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const permission: AccessPermission | AccessPermission[] =
      request.method === "GET" ? ["readContent", "manageOperations"] : "manageOperations";
    await accessPreHandler(auth, persistence, settings, permission)(request, reply);
  };
}

export function fundraisingAccessPreHandler(
  auth: PantryAuth,
  persistence: Persistence,
  settings: Persistence["settingsRepository"],
) {
  return accessPreHandler(auth, persistence, settings, "manageFundraising");
}

export function authenticatedPreHandler(
  auth: PantryAuth,
  persistence: Persistence,
  settings: Persistence["settingsRepository"],
) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const context = await authenticatedContext(auth, persistence, settings, request);
    if (!context) {
      sendProblem(reply, 401, "Sign-in is required.");
      return;
    }
    request.pantryAuthContext = context;
  };
}

function sessionAuthenticatedPreHandler(
  auth: PantryAuth,
  persistence: Persistence,
  settings: Persistence["settingsRepository"],
) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const context = await authenticatedContext(auth, persistence, settings, request, false);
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
  settings: Persistence["settingsRepository"],
): void {
  app.get(
    "/me",
    { schema: { tags: ["identity"], response: { 200: sessionSchema } } },
    async (request) => {
      const context = await authenticatedContext(auth, persistence, settings, request);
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
    sessionAuthenticatedPreHandler(auth, persistence, settings),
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
      preHandler: administratorPreHandler(auth, persistence, settings),
    },
    (request) => settings.writeBranding(request.body),
  );
  app.get(
    "/roles",
    {
      schema: { tags: ["identity"], response: { 200: roleAccessSettingsSchema } },
      preHandler: accessPreHandler(auth, persistence, settings, "manageUsers"),
    },
    () => settings.readRoleAccess(),
  );
  app.put(
    "/roles",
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
      preHandler: accessPreHandler(auth, persistence, settings, "manageUsers"),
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
