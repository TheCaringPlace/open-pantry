import { createPersistence, type Persistence } from "@thecaringplace/open-pantry-persistence";
import { brandingSchema } from "@thecaringplace/open-pantry-contracts";
import { config, requireSecret } from "@thecaringplace/open-pantry-api-common/config.js";
import { registerTimeTrackerRoutes } from "./time-tracking/routes.js";
import { createCommonServer } from "@thecaringplace/open-pantry-api-common/server/common.js";

export function buildTrackerServer() {
  if (!config.databaseUrl) {
    throw new Error("DEV_DATABASE_URL or DATABASE_URL is required to start the Time Tracker API.");
  }
  requireSecret(config.timeTrackerTokenSecret, "TIME_TRACKER_TOKEN_SECRET");
  return createTrackerServer(createPersistence(config.databaseUrl));
}

export function createTrackerServer(persistence: Persistence) {
  const app = createCommonServer({
    persistence,
    frontend: { basePath: "/", directory: config.trackerStaticDirectory },
    apiBasePath: "/api",
  });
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
        () => persistence.settingsRepository.readBranding(),
      );
    },
    { prefix: "/api" },
  );
  app.register(async (trackerRoutes) => registerTimeTrackerRoutes(trackerRoutes, persistence), {
    prefix: "/api",
  });
  return app;
}
