import { createPersistence, type Persistence } from "@thecaringplace/open-pantry-persistence";
import { createPantryAuth, type PantryAuth } from "./auth/auth.js";
import { registerAuthManagementRoutes, registerAuthRoutes } from "./auth/routes.js";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";
import { registerFieldDefinitionRoutes } from "./forms/routes.js";
import { registerClientRoutes } from "./clients/routes.js";
import { registerFacilityRoutes } from "./facilities/routes.js";
import { registerServiceDefinitionRoutes } from "./services/routes.js";
import { registerVisitRoutes } from "./visits/routes.js";
import { registerReportRoutes } from "./reports/routes.js";
import { registerTimeEntryAdminRoutes } from "./time-tracking/admin-routes.js";
import { registerUserRoutes } from "./users/routes.js";
import { registerVolunteerRoutes } from "./volunteers/routes.js";
import { SettingsStore } from "./settings/settings-store.js";
import { createCommonServer } from "@thecaringplace/open-pantry-api-common/server/common.js";

export function buildPortalServer() {
  if (!config.databaseUrl) {
    throw new Error("DEV_DATABASE_URL or DATABASE_URL is required to start the Portal API.");
  }
  const persistence = createPersistence(config.databaseUrl);
  const auth = createPantryAuth(persistence.pool);
  const settings = new SettingsStore(config.settingsDirectory);
  return createPortalServer(persistence, auth, settings);
}

export function buildPortalServerForTests(
  persistence: Persistence,
  auth: PantryAuth,
  settings: SettingsStore,
) {
  return createPortalServer(persistence, auth, settings);
}

function createPortalServer(persistence: Persistence, auth: PantryAuth, settings: SettingsStore) {
  const app = createCommonServer({
    persistence,
    frontend: { basePath: "/portal", directory: config.portalStaticDirectory },
    onClose: () => settings.close(),
  });

  app.register(async (authRoutes) => registerAuthRoutes(authRoutes, auth), {
    prefix: "/api/auth",
  });
  app.register(
    async (authManagementRoutes) =>
      registerAuthManagementRoutes(authManagementRoutes, auth, persistence, settings),
    { prefix: "/api" },
  );
  app.register(async (userRoutes) => registerUserRoutes(userRoutes, auth, persistence, settings), {
    prefix: "/api",
  });
  app.register(
    async (formRoutes) => registerFieldDefinitionRoutes(formRoutes, auth, persistence, settings),
    { prefix: "/api" },
  );
  app.register(
    async (volunteerRoutes) =>
      registerVolunteerRoutes(volunteerRoutes, auth, persistence, settings),
    { prefix: "/api" },
  );
  app.register(
    async (timeEntryRoutes) =>
      registerTimeEntryAdminRoutes(timeEntryRoutes, auth, persistence, settings),
    { prefix: "/api" },
  );
  app.register(
    async (clientRoutes) => registerClientRoutes(clientRoutes, auth, persistence, settings),
    { prefix: "/api" },
  );
  app.register(
    async (facilityRoutes) => registerFacilityRoutes(facilityRoutes, auth, persistence, settings),
    { prefix: "/api" },
  );
  app.register(
    async (serviceRoutes) =>
      registerServiceDefinitionRoutes(serviceRoutes, auth, persistence, settings),
    { prefix: "/api" },
  );
  app.register(
    async (visitRoutes) => registerVisitRoutes(visitRoutes, auth, persistence, settings),
    { prefix: "/api" },
  );
  app.register(
    async (reportRoutes) => registerReportRoutes(reportRoutes, auth, persistence, settings),
    { prefix: "/api" },
  );

  return app;
}
