import { createPersistence, type Persistence } from "@thecaringplace/open-pantry-persistence";
import { brandingSchema } from "@thecaringplace/open-pantry-contracts";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";
import { registerTimeTrackerRoutes } from "./time-tracking/routes.js";
import { createCommonServer } from "@thecaringplace/open-pantry-api-common/server/common.js";
import { TrackerBrandingStore } from "./branding-store.js";
import { TrackerFormsStore } from "./forms-store.js";
import { registerClientKioskRoutes } from "./client-kiosk/routes.js";

export function buildTrackerServer() {
  if (!config.databaseUrl) {
    throw new Error("DEV_DATABASE_URL or DATABASE_URL is required to start the Time Tracker API.");
  }
  return createTrackerServer(createPersistence(config.databaseUrl));
}

export function buildTrackerServerForTests(
  persistence: Persistence,
  settingsDirectory = config.settingsDirectory,
) {
  return createTrackerServer(persistence, settingsDirectory);
}

function createTrackerServer(
  persistence: Persistence,
  settingsDirectory = config.settingsDirectory,
) {
  const app = createCommonServer({
    persistence,
    frontend: { basePath: "/time-tracker", directory: config.trackerStaticDirectory },
    additionalFrontends: [
      { basePath: "/client-kiosk", directory: config.clientKioskStaticDirectory },
    ],
  });
  const branding = new TrackerBrandingStore(settingsDirectory);
  const forms = new TrackerFormsStore(settingsDirectory);
  app.get(
    "/api/branding",
    { schema: { tags: ["branding"], response: { 200: brandingSchema } } },
    () => branding.read(),
  );
  app.register(async (trackerRoutes) => registerTimeTrackerRoutes(trackerRoutes, persistence.db), {
    prefix: "/api",
  });
  app.register(
    async (clientKioskRoutes) =>
      registerClientKioskRoutes(clientKioskRoutes, persistence.db, forms),
    {
      prefix: "/api",
    },
  );
  return app;
}
