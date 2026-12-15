import {
  formsConfigurationSchema,
  formsResponseSchema,
  resolveForms,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import { administratorPreHandler, authenticatedPreHandler } from "../auth/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import type { SettingsStore } from "../settings/settings-store.js";

export function registerFieldDefinitionRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  app.get(
    "/forms",
    {
      schema: { tags: ["forms"], response: { 200: formsResponseSchema } },
      preHandler: authenticatedPreHandler(auth, persistence, settings),
    },
    async () => resolveForms(await settings.readForms()),
  );

  app.get(
    "/forms/configuration",
    {
      schema: { tags: ["forms"], response: { 200: formsConfigurationSchema } },
      preHandler: administratorPreHandler(auth, persistence, settings),
    },
    () => settings.readForms(),
  );

  app.put(
    "/forms/configuration",
    {
      schema: {
        tags: ["forms"],
        body: formsConfigurationSchema,
        response: { 200: formsConfigurationSchema },
      },
      preHandler: administratorPreHandler(auth, persistence, settings),
    },
    (request) => settings.writeForms(request.body),
  );
}
