import { isDeepStrictEqual } from "node:util";
import { systemConfigurationSchema } from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "../auth/auth.js";
import { administratorPreHandler, allAccessPreHandler } from "../auth/routes.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import type { SettingsStore } from "./settings-store.js";
import { refreshIncomeBands } from "./refresh-income-bands.js";

export function registerConfigurationRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  app.get(
    "/configuration",
    {
      schema: {
        tags: ["configuration"],
        summary: "Export application configuration",
        response: { 200: systemConfigurationSchema },
      },
      preHandler: administratorPreHandler(auth, persistence.pool, settings),
    },
    () => settings.readConfiguration(),
  );

  app.put(
    "/configuration",
    {
      schema: {
        tags: ["configuration"],
        summary: "Import application configuration",
        body: systemConfigurationSchema,
        response: { 200: systemConfigurationSchema },
      },
      preHandler: allAccessPreHandler(auth, persistence.pool, settings, [
        "manageSettings",
        "manageUsers",
      ]),
    },
    async (request, reply) => {
      const configuration = systemConfigurationSchema.parse(request.body);
      const currentBudgets = await settings.readFinancialBudgets();
      const currentCategories = await settings.readFinancialCategories();
      const changesFinancials =
        !isDeepStrictEqual(
          {
            ...configuration.financialBudgets,
            budgets: configuration.financialBudgets.budgets.toSorted(
              (left, right) => left.year - right.year,
            ),
          },
          {
            ...currentBudgets,
            budgets: currentBudgets.budgets.toSorted((left, right) => left.year - right.year),
          },
        ) || !isDeepStrictEqual(configuration.financialCategories, currentCategories);
      const context = request.pantryAuthContext!;
      if (
        changesFinancials &&
        !context.roles.includes("admin") &&
        !context.access.includes("manageFinancials")
      ) {
        return sendProblem(
          reply,
          403,
          "Changing Financials configuration requires Financials access.",
        );
      }

      const saved = await settings.writeConfiguration(configuration);
      const actorId = request.pantryAuthContext!.user.id;
      await refreshIncomeBands(persistence.db, actorId, saved.incomeBands);
      return saved;
    },
  );
}
