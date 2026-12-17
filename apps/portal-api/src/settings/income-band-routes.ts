import { requirePantryAuthContext } from "../auth/auth-context.js";
import {
  hudPreviewRequestSchema,
  hudPreviewSchema,
  hudRegionOptionsSchema,
  hudRegionQuerySchema,
  hudSyncStatusSchema,
  incomeBandSettingsSchema,
  problemDetailsSchema,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import { administratorPreHandler } from "../auth/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { FastifyReply } from "fastify";
import type { SettingsStore } from "./settings-store.js";
import { refreshIncomeBands } from "./refresh-income-bands.js";
import { fetchHudIncomeBands, HudRequestError, listHudRegions } from "./hud-income-limits.js";

export function registerIncomeBandRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const requireAdministrator = administratorPreHandler(auth, persistence, settings);
  app.get(
    "/income-bands",
    {
      schema: { tags: ["income bands"], response: { 200: incomeBandSettingsSchema } },
      preHandler: requireAdministrator,
    },
    () => settings.readIncomeBands(),
  );

  app.put(
    "/income-bands",
    {
      schema: {
        tags: ["income bands"],
        body: incomeBandSettingsSchema,
        response: { 200: incomeBandSettingsSchema },
      },
      preHandler: requireAdministrator,
    },
    async (request) => {
      const saved = await settings.writeIncomeBands(request.body);
      const actorId = requirePantryAuthContext(request).user.id;
      await refreshIncomeBands(persistence, actorId, saved);
      return saved;
    },
  );

  app.get(
    "/income-bands/hud",
    {
      schema: { tags: ["income bands"], response: { 200: hudSyncStatusSchema } },
      preHandler: requireAdministrator,
    },
    () => ({ enabled: Boolean(config.hudApiToken) }),
  );

  app.get(
    "/income-bands/hud/regions",
    {
      schema: {
        tags: ["income bands"],
        querystring: hudRegionQuerySchema,
        response: {
          200: hudRegionOptionsSchema,
          502: problemDetailsSchema,
          503: problemDetailsSchema,
        },
      },
      preHandler: requireAdministrator,
    },
    (request, reply) => withHudToken(reply, (token) => listHudRegions(token, request.query.scope)),
  );

  app.post(
    "/income-bands/hud/preview",
    {
      schema: {
        tags: ["income bands"],
        body: hudPreviewRequestSchema,
        response: { 200: hudPreviewSchema, 502: problemDetailsSchema, 503: problemDetailsSchema },
      },
      preHandler: requireAdministrator,
    },
    (request, reply) =>
      withHudToken(reply, (token) => fetchHudIncomeBands(token, request.body.region)),
  );
}

async function withHudToken<T>(reply: FastifyReply, load: (token: string) => Promise<T>) {
  const token = config.hudApiToken;
  if (!token) {
    return sendProblem(reply, 503, "HUD sync is unavailable until a HUD API token is configured.");
  }
  try {
    return await load(token);
  } catch (error) {
    const detail =
      error instanceof HudRequestError
        ? error.message
        : "Could not load usable data from HUD. Try again later.";
    return sendProblem(reply, 502, detail);
  }
}
