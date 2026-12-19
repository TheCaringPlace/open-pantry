import { createPersistence, type Persistence } from "@thecaringplace/open-pantry-persistence";
import { brandingSchema } from "@thecaringplace/open-pantry-contracts";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";
import { registerTimeTrackerRoutes } from "./time-tracking/routes.js";
import { createCommonServer } from "@thecaringplace/open-pantry-api-common/server/common.js";
import { TrackerBrandingStore } from "./branding-store.js";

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
    frontend: { basePath: "/", directory: config.trackerStaticDirectory },
    apiBasePath: "/api",
  });
  const branding = new TrackerBrandingStore(settingsDirectory);
  app.register(
    async (brandingRoutes) => {
      brandingRoutes.get(
        "/branding",
        {
          schema: {
            tags: ["branding"],
            summary: "Get Tracker branding",
            response: { 200: brandingSchema },
          },
        },
        () => branding.read(),
      );
    },
    { prefix: "/api" },
  );
  app.register(async (trackerRoutes) => registerTimeTrackerRoutes(trackerRoutes, persistence), {
    prefix: "/api",
  });
  return app;
}
