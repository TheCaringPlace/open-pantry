import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "@fastify/type-provider-zod";
import Fastify from "fastify";
import { Kysely } from "kysely";
import { PGliteDialect } from "kysely-pglite-dialect";
import type { Persistence, PersistenceDatabase } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "@thecaringplace/open-pantry-portal-api/auth/auth.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import { registerFacilityRoutes } from "@thecaringplace/open-pantry-portal-api/facilities/routes.js";
import { registerServiceDefinitionRoutes } from "@thecaringplace/open-pantry-portal-api/services/routes.js";

const now = "2026-12-01T10:00:00.000Z";
const facilityHours = {
  monday: { open: null, close: null },
  tuesday: { open: null, close: null },
  wednesday: { open: null, close: null },
  thursday: { open: null, close: null },
  friday: { open: null, close: null },
  saturday: { open: null, close: null },
  sunday: { open: null, close: null },
};
const facilityBody = {
  name: "New Pantry",
  address1: null,
  address2: null,
  city: null,
  region: null,
  postalCode: null,
  active: true,
  email: null,
  phone: null,
  timezone: "America/New_York",
  services: [],
  hours: facilityHours,
  customFields: {},
};
const serviceBody = {
  name: "New service",
  description: "",
  categoryId: "category-1",
  active: true,
  customFields: {},
};
const categoryBody = {
  name: "New category",
  times: 1,
  per: 2,
  periodUnit: "week" as const,
  recordBy: "household" as const,
  requirements: {},
  customFields: {},
};

describe("operations API access", () => {
  let pglite: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let app: PantryFastifyInstance;
  let settings: SettingsStore;
  let settingsDirectory: string;
  let currentRole = "viewer";

  beforeAll(async () => {
    pglite = new PGlite();
    db = new Kysely<PersistenceDatabase>({ dialect: new PGliteDialect(pglite) });
    await db.schema
      .createTable("facilities")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .addColumn("address1", "text")
      .addColumn("address2", "text")
      .addColumn("city", "text")
      .addColumn("region", "text")
      .addColumn("postalCode", "text")
      .addColumn("active", "boolean", (column) => column.notNull())
      .addColumn("email", "text")
      .addColumn("phone", "text")
      .addColumn("timezone", "text", (column) => column.notNull())
      .addColumn("services", "jsonb", (column) => column.notNull())
      .addColumn("hours", "jsonb", (column) => column.notNull())
      .addColumn("customFields", "jsonb", (column) => column.notNull())
      .addColumn("createdBy", "text")
      .addColumn("createdAt", "text", (column) => column.notNull())
      .addColumn("updatedBy", "text")
      .addColumn("updatedAt", "text", (column) => column.notNull())
      .execute();
    await db.schema
      .createTable("serviceCategories")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .addColumn("times", "integer", (column) => column.notNull())
      .addColumn("per", "integer", (column) => column.notNull())
      .addColumn("periodUnit", "text", (column) => column.notNull())
      .addColumn("recordBy", "text", (column) => column.notNull())
      .addColumn("requirements", "jsonb", (column) => column.notNull())
      .addColumn("customFields", "jsonb", (column) => column.notNull())
      .addColumn("createdBy", "text")
      .addColumn("createdAt", "text", (column) => column.notNull())
      .addColumn("updatedBy", "text")
      .addColumn("updatedAt", "text", (column) => column.notNull())
      .execute();
    await db.schema
      .createTable("serviceDefinitions")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .addColumn("description", "text", (column) => column.notNull())
      .addColumn("categoryId", "text", (column) => column.notNull())
      .addColumn("active", "boolean", (column) => column.notNull())
      .addColumn("customFields", "jsonb", (column) => column.notNull())
      .addColumn("createdBy", "text")
      .addColumn("createdAt", "text", (column) => column.notNull())
      .addColumn("updatedBy", "text")
      .addColumn("updatedAt", "text", (column) => column.notNull())
      .execute();

    await db
      .insertInto("facilities")
      .values({
        id: "facility-1",
        ...facilityBody,
        createdBy: null,
        createdAt: now,
        updatedBy: null,
        updatedAt: now,
      })
      .execute();
    await db
      .insertInto("serviceCategories")
      .values({
        id: "category-1",
        ...categoryBody,
        createdBy: null,
        createdAt: now,
        updatedBy: null,
        updatedAt: now,
      })
      .execute();
    await db
      .insertInto("serviceDefinitions")
      .values({
        id: "service-1",
        ...serviceBody,
        createdBy: null,
        createdAt: now,
        updatedBy: null,
        updatedAt: now,
      })
      .execute();

    const fakeAuth = {
      api: {
        getSession: async () => ({
          user: { id: "user-1", name: "Test User", email: "test@example.com" },
        }),
      },
    };
    // The test auth only implements the admin-session surface used by these routes.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const auth = fakeAuth as unknown as PantryAuth;
    const fakePool = {
      query: async () => ({ rows: [{ role: currentRole }] }),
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

    settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-operations-access-test-"));
    settings = new SettingsStore(settingsDirectory);
    await settings.initialize();
    await settings.writeRoleAccess({
      roles: [
        { id: "volunteer", label: "Volunteer", permissions: [] },
        { id: "viewer", label: "Viewer", permissions: ["readContent"] },
        { id: "writer", label: "Writer", permissions: ["writeContent"] },
        { id: "operator", label: "Operator", permissions: ["manageOperations"] },
      ],
    });

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerFacilityRoutes(app, auth, persistence, settings);
    registerServiceDefinitionRoutes(app, auth, persistence, settings);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await db.destroy();
    await rm(settingsDirectory, { recursive: true, force: true });
  });

  it("allows readContent and manageOperations to read operations resources", async () => {
    const readRoutes = [
      "/facilities",
      "/facilities/facility-1",
      "/services",
      "/services/service-1",
      "/service-categories",
    ];
    for (const role of ["viewer", "writer", "operator"]) {
      currentRole = role;
      for (const url of readRoutes) {
        const response = await app.inject(url);
        assert.equal(response.statusCode, 200, `${role} GET ${url}: ${response.body}`);
      }
    }
    currentRole = "volunteer";
    assert.equal((await app.inject("/facilities")).statusCode, 403);
  });

  it("denies every facility, service, and category mutation without manageOperations", async () => {
    const mutations = [
      { method: "POST", url: "/facilities", payload: facilityBody },
      { method: "PATCH", url: "/facilities/facility-1", payload: { name: "Updated" } },
      { method: "DELETE", url: "/facilities/facility-1" },
      { method: "POST", url: "/facilities/facility-1/time-tracker-code" },
      { method: "POST", url: "/services", payload: serviceBody },
      { method: "PATCH", url: "/services/service-1", payload: { name: "Updated" } },
      { method: "DELETE", url: "/services/service-1" },
      { method: "POST", url: "/service-categories", payload: categoryBody },
      {
        method: "PATCH",
        url: "/service-categories/category-1",
        payload: { name: "Updated" },
      },
      { method: "DELETE", url: "/service-categories/category-1" },
    ] as const;

    for (const role of ["viewer", "writer", "volunteer"]) {
      currentRole = role;
      for (const mutation of mutations) {
        const response = await app.inject({ ...mutation });
        assert.equal(
          response.statusCode,
          403,
          `${role} ${mutation.method} ${mutation.url}: ${response.body}`,
        );
      }
    }
  });

  it("allows manageOperations to create, update, delete, and generate setup codes", async () => {
    currentRole = "operator";

    const facility = await app.inject({
      method: "POST",
      url: "/facilities",
      payload: facilityBody,
    });
    assert.equal(facility.statusCode, 201, facility.body);
    const facilityId = facility.json<{ id: string }>().id;
    assert.equal(
      (
        await app.inject({
          method: "PATCH",
          url: `/facilities/${facilityId}`,
          payload: { name: "Updated Pantry" },
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: `/facilities/${facilityId}/time-tracker-code`,
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (await app.inject({ method: "DELETE", url: `/facilities/${facilityId}` })).statusCode,
      204,
    );

    const category = await app.inject({
      method: "POST",
      url: "/service-categories",
      payload: categoryBody,
    });
    assert.equal(category.statusCode, 201, category.body);
    const categoryId = category.json<{ id: string }>().id;
    assert.equal(
      (
        await app.inject({
          method: "PATCH",
          url: `/service-categories/${categoryId}`,
          payload: { name: "Updated category" },
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (await app.inject({ method: "DELETE", url: `/service-categories/${categoryId}` })).statusCode,
      204,
    );

    const service = await app.inject({
      method: "POST",
      url: "/services",
      payload: serviceBody,
    });
    assert.equal(service.statusCode, 201, service.body);
    const serviceId = service.json<{ id: string }>().id;
    assert.equal(
      (
        await app.inject({
          method: "PATCH",
          url: `/services/${serviceId}`,
          payload: { name: "Updated service" },
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (await app.inject({ method: "DELETE", url: `/services/${serviceId}` })).statusCode,
      204,
    );
  });
});
