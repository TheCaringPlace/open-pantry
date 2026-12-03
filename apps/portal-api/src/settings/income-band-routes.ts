import { findIncomeBand, incomeBandSettingsSchema } from "@thecaringplace/open-pantry-contracts";
import { jsonb, type Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "../auth/auth.js";
import { administratorPreHandler } from "../auth/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import type { SettingsStore } from "./settings-store.js";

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
      preHandler: administratorPreHandler(auth, persistence.pool, settings),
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
      preHandler: administratorPreHandler(auth, persistence.pool, settings),
    },
    async (request) => {
      const saved = await settings.writeIncomeBands(request.body);
      const actorId = request.pantryAuthContext!.user.id;
      const now = new Date().toISOString();
      await persistence.db.transaction().execute(async (transaction) => {
        const households = await transaction
          .selectFrom("households")
          .select(["id", "totalIndividuals", "incomeTotal"])
          .execute();
        for (const household of households) {
          await transaction
            .updateTable("households")
            .set({
              incomeBand: jsonb(
                findIncomeBand(household.incomeTotal, household.totalIndividuals, saved),
              ),
              updatedBy: actorId,
              updatedAt: now,
            })
            .where("id", "=", household.id)
            .execute();
        }
      });
      return saved;
    },
  );
}
