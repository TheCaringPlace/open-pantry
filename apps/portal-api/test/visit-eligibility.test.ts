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
import { Kysely, sql } from "kysely";
import { PGliteDialect } from "kysely-pglite-dialect";
import type { Persistence, PersistenceDatabase } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "@thecaringplace/open-pantry-portal-api/auth/auth.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { registerVisitRoutes } from "@thecaringplace/open-pantry-portal-api/visits/routes.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";

describe("visit service eligibility API", () => {
  let pglite: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let app: PantryFastifyInstance;
  let settingsDirectory: string;

  before(async () => {
    pglite = new PGlite();
    db = new Kysely<PersistenceDatabase>({ dialect: new PGliteDialect(pglite) });
    await db.schema
      .createTable("people")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("householdId", "text", (column) => column.notNull())
      .addColumn("roles", sql`text[]`, (column) => column.notNull())
      .execute();
    await db.schema
      .createTable("serviceCategories")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .addColumn("times", "numeric", (column) => column.notNull())
      .addColumn("per", "numeric", (column) => column.notNull())
      .addColumn("periodUnit", "text", (column) => column.notNull())
      .addColumn("recordBy", "text", (column) => column.notNull())
      .execute();
    await db.schema
      .createTable("serviceDefinitions")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .addColumn("categoryId", "text", (column) => column.notNull())
      .execute();
    await db.schema
      .createTable("visits")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("clientId", "text", (column) => column.notNull())
      .addColumn("occurredAt", "timestamptz", (column) => column.notNull())
      .addColumn("administrations", "jsonb", (column) => column.notNull())
      .addColumn("status", "text", (column) => column.notNull())
      .execute();

    const occurredAt = new Date("2026-12-01T19:17:06.582Z");
    await db
      .insertInto("people")
      .values({ id: "client-1", roles: ["client"], householdId: "household-1" })
      .execute();
    await db
      .insertInto("serviceCategories")
      .values({
        id: "category-1",
        name: "Food",
        times: 1,
        per: 2,
        periodUnit: "week",
        recordBy: "client",
      })
      .execute();
    await db
      .insertInto("serviceDefinitions")
      .values({ id: "service-1", name: "Food box", categoryId: "category-1" })
      .execute();
    await db
      .insertInto("visits")
      .values({
        id: "visit-1",
        clientId: "client-1",
        occurredAt: new Date(occurredAt.getTime() - 24 * 60 * 60 * 1000).toISOString(),
        administrations: [
          { serviceId: "service-1", serviceName: "Food box", quantity: 1, customFields: {} },
        ],
        status: "completed",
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
    const fakePool = {
      query: async () => ({ rows: [{ role: "admin" }] }),
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const pool = fakePool as unknown as Persistence["pool"];
    const persistence: Persistence = {
      db,
      pool,
      checkConnection: async () => undefined,
      ensureSchema: async () => undefined,
      close: async () => undefined,
    };
    settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-visit-test-"));
    const settings = new SettingsStore(settingsDirectory);
    await settings.initialize();
    registerVisitRoutes(app, auth, persistence, settings);
    await app.ready();
  });

  after(async () => {
    await app.close();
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
          recordBy: "client",
          previousUses: 1,
        },
      ],
    });
  });
});
