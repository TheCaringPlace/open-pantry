import { requirePantryAuthContext } from "../auth/auth-context.js";
import { incomeBandSettingsSchema } from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import { administratorPreHandler } from "../auth/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import type { SettingsStore } from "./settings-store.js";
import { refreshIncomeBands } from "./refresh-income-bands.js";

export function registerIncomeBandRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  app.get(
    "/income-bands",
    {
      schema: { tags: ["income bands"], response: { 200: incomeBandSettingsSchema } },
      preHandler: administratorPreHandler(auth, persistence, settings),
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
      preHandler: administratorPreHandler(auth, persistence, settings),
    },
    async (request) => {
      const saved = await settings.writeIncomeBands(request.body);
      const actorId = requirePantryAuthContext(request).user.id;
      await refreshIncomeBands(persistence, actorId, saved);
      return saved;
    },
  );
}
