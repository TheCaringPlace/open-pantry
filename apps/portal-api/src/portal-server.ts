import { createPersistence, type Persistence } from "@thecaringplace/open-pantry-persistence";
import { createPantryAuth, type PantryAuth } from "@thecaringplace/open-pantry-auth";
import { sendPasswordSetupEmail } from "./mail/password-setup.js";
import { registerAuthManagementRoutes, registerAuthRoutes } from "./auth/routes.js";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";
import { registerFieldDefinitionRoutes } from "./forms/routes.js";
import { registerFacilityRoutes } from "./facilities/routes.js";
import { registerCampaignRoutes } from "./campaigns/routes.js";
import { registerDonationRoutes } from "./donations/routes.js";
import { registerServiceDefinitionRoutes } from "./services/routes.js";
import { registerVisitRoutes } from "./visits/routes.js";
import { registerOrderRoutes } from "./orders/routes.js";
import { registerReportRoutes } from "./reports/routes.js";
import { registerTimeEntryAdminRoutes } from "./time-tracking/admin-routes.js";
import { registerUserRoutes } from "./users/routes.js";
import { registerPeopleRoutes } from "./people/routes.js";
import { registerNoteRoutes } from "./notes/routes.js";
import { registerAttachmentRoutes } from "./attachments/routes.js";
import { registerVolunteerBadgeRoutes } from "./people/badge-routes.js";
import { registerClientBadgeRoutes } from "./people/client-badge-routes.js";
import { SettingsStore } from "./settings/settings-store.js";
import { createCommonServer } from "@thecaringplace/open-pantry-api-common/server/common.js";

export function buildPortalServer() {
  if (!config.databaseUrl) {
    throw new Error("DEV_DATABASE_URL or DATABASE_URL is required to start the Portal API.");
  }
  const persistence = createPersistence(config.databaseUrl);
  const auth = createPantryAuth(persistence.betterAuthPool, sendPasswordSetupEmail);
  const settings = new SettingsStore(config.settingsDirectory);
  return createPortalServer(persistence, auth, settings);
}

export function createPortalServer(
  persistence: Persistence,
  auth: PantryAuth,
  settings: SettingsStore,
) {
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
  app.register(
    async (badgeRoutes) => registerClientBadgeRoutes(badgeRoutes, auth, persistence, settings),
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
    async (timeEntryRoutes) =>
      registerTimeEntryAdminRoutes(timeEntryRoutes, auth, persistence, settings),
    { prefix: "/api" },
  );
  app.register(
    async (peopleRoutes) => registerPeopleRoutes(peopleRoutes, auth, persistence, settings),
    { prefix: "/api" },
  );
  app.register(
    async (campaignRoutes) => registerCampaignRoutes(campaignRoutes, auth, persistence, settings),
    { prefix: "/api" },
  );
  app.register(
    async (donationRoutes) => registerDonationRoutes(donationRoutes, auth, persistence, settings),
    { prefix: "/api" },
  );
  app.register(
    async (badgeRoutes) => registerVolunteerBadgeRoutes(badgeRoutes, auth, persistence, settings),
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
    async (orderRoutes) => registerOrderRoutes(orderRoutes, auth, persistence, settings),
    { prefix: "/api" },
  );
  app.register(async (noteRoutes) => registerNoteRoutes(noteRoutes, auth, persistence, settings), {
    prefix: "/api",
  });
  app.register(
    async (attachmentRoutes) =>
      registerAttachmentRoutes(
        attachmentRoutes,
        auth,
        persistence,
        settings,
        config.attachmentsDirectory,
      ),
    { prefix: "/api" },
  );
  app.register(
    async (reportRoutes) => registerReportRoutes(reportRoutes, auth, persistence, settings),
    { prefix: "/api" },
  );

  return app;
}
