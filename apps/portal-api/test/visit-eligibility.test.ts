import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll as after, beforeAll as before, describe, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "@fastify/type-provider-zod";
import Fastify from "fastify";
import { Kysely } from "kysely";
import { PGliteDialect } from "kysely-pglite-dialect";
import type { PersistenceDatabase } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { registerVisitRoutes } from "@thecaringplace/open-pantry-portal-api/visits/routes.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import { connectTestPersistence } from "./support/persistence.js";

describe("visit service eligibility API", () => {
  let pglite: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let app: PantryFastifyInstance;
  let settingsDirectory: string;
  let closePersistence: (() => Promise<void>) | undefined;

  before(async () => {
    pglite = new PGlite();
    db = new Kysely<PersistenceDatabase>({ dialect: new PGliteDialect(pglite) });
    const connected = await connectTestPersistence(pglite);
    const { persistence } = connected;
    closePersistence = connected.close;
    await persistence.migrate();

    const occurredAt = new Date("2026-12-01T19:17:06.582Z");
    await db
      .insertInto("people")
      .values({ id: "client-1", roles: ["client"] })
      .execute();
    await db
      .insertInto("serviceCategories")
      .values({
        id: "category-1",
        name: "Food",
        times: 1,
        per: 2,
        periodUnit: "week",
        requirements: { photoId: false, proofOfAddress: false, signature: false },
      })
      .execute();
    await db
      .insertInto("serviceDefinitions")
      .values({ id: "service-1", name: "Food box", categoryId: "category-1", active: true })
      .execute();
    await db
      .insertInto("visits")
      .values({
        id: "visit-1",
        clientId: "client-1",
        occurredAt: new Date(occurredAt.getTime() - 24 * 60 * 60 * 1000).toISOString(),
        status: "completed",
        legacyId: "",
      })
      .execute();
    await db
      .insertInto("visitAdministrations")
      .values({
        visitId: "visit-1",
        position: 0,
        serviceId: "service-1",
        serviceName: "Food box",
        quantity: 1,
        customFields: {},
      })
      .execute();

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    const fakeAuth = {
      api: {
        getSession: async () => ({
          user: { id: "admin-1", name: "Admin User", email: "admin@example.com" },
        }),
      },
    };
    // The test auth only implements the admin-session surface used by this route.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const auth = fakeAuth as unknown as PantryAuth;
    settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-visit-test-"));
    const settings = new SettingsStore(settingsDirectory);
    await settings.initialize();
    registerVisitRoutes(app, auth, persistence, settings);
    await app.ready();
  });

  after(async () => {
    await app.close();
    await closePersistence?.();
    await db.destroy();
    await rm(settingsDirectory, { recursive: true, force: true });
  });

  it("serializes numeric category limits for a single requested service", async () => {
    const query = new URLSearchParams({
      clientId: "client-1",
      occurredAt: "2026-12-01T19:17:06.582Z",
      serviceIds: "service-1",
    });
    const response = await app.inject(`/visits/eligibility?${query}`);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      ineligibleCategories: [
        {
          categoryId: "category-1",
          categoryName: "Food",
          serviceNames: ["Food box"],
          times: 1,
          per: 2,
          periodUnit: "week",
          previousUses: 1,
        },
      ],
    });
  });
});
