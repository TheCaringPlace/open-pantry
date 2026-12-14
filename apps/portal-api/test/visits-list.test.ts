import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "@fastify/type-provider-zod";
import { personSchema, visitSchema } from "@thecaringplace/open-pantry-contracts";
import {
  applicationSchemaSql,
  type Persistence,
  type PersistenceDatabase,
} from "@thecaringplace/open-pantry-persistence";
import Fastify from "fastify";
import { Kysely } from "kysely";
import { PGliteDialect } from "kysely-pglite-dialect";
import { afterAll as after, beforeAll as before, describe, it } from "vitest";
import type { PantryAuth } from "@thecaringplace/open-pantry-portal-api/auth/auth.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import { registerVisitRoutes } from "@thecaringplace/open-pantry-portal-api/visits/routes.js";
import { connectTestPersistence } from "./support/persistence.js";

describe("visit list API", () => {
  let database: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let persistence: Persistence;
  let app: PantryFastifyInstance;
  let settingsDirectory: string;
  let closePersistence: (() => Promise<void>) | undefined;

  before(async () => {
    database = new PGlite();
    db = new Kysely<PersistenceDatabase>({ dialect: new PGliteDialect(database) });
    await database.exec(applicationSchemaSql);

    const now = new Date().toISOString();
    const { householdMembers: _householdMembers, ...client } = personSchema.parse({
      id: "client-1",
      roles: ["client"],
      firstName: "First",
      middleName: "",
      lastName: "Client",
      birthday: null,
      gender: null,
      raceEthnicity: null,
      maritalStatus: null,
      facilityId: null,
      legacyId: null,
      email: null,
      phone: null,
      createdBy: null,
      createdAt: now,
      updatedBy: null,
      updatedAt: now,
      customFields: {},
    });
    await db.insertInto("people").values(client).execute();

    const visits = Array.from({ length: 101 }, (_, index) =>
      visitSchema.parse({
        id: `visit-${String(index).padStart(3, "0")}`,
        occurredAt: new Date(Date.parse("2026-12-01T19:17:06.582Z") - index * 1_000).toISOString(),
        performedByVolunteerId: null,
        status: "completed",
        legacyId: "",
        clientId: client.id,
        administrations: [],
        createdBy: null,
        createdAt: new Date(Date.parse("2026-12-01T19:17:06.582Z") + index * 1_000).toISOString(),
        updatedBy: null,
        updatedAt: now,
        customFields: {},
      }),
    );
    await db.insertInto("visits").values(visits).execute();

    const fakeAuth = {
      api: {
        getSession: async () => ({
          user: { id: "admin-1", name: "Admin User", email: "admin@example.test" },
        }),
      },
    };
    // This route test only needs an authenticated admin session.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const auth = fakeAuth as unknown as PantryAuth;
    const connected = await connectTestPersistence(database);
    persistence = connected.persistence;
    closePersistence = connected.close;

    settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-visits-list-test-"));
    const settings = new SettingsStore(settingsDirectory);
    await settings.initialize();

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerVisitRoutes(app, auth, persistence, settings);
    await app.ready();
  });

  after(async () => {
    await app.close();
    await closePersistence?.();
    await db.destroy();
    if (settingsDirectory) {
      await rm(settingsDirectory, { recursive: true, force: true });
    }
  });

  it("returns cursor-paginated items using the shared response shape", async () => {
    const firstPage = await app.inject("/visits");

    assert.equal(firstPage.statusCode, 200, firstPage.body);
    const firstResult = firstPage.json();
    assert.equal(firstResult.items.length, 50);
    assert.equal(firstResult.items[0].id, "visit-000");
    assert.equal(typeof firstResult.cursor, "string");
    assert.equal("visits" in firstResult, false);
    assert.equal("pagination" in firstResult, false);

    const secondPage = await app.inject(`/visits?cursor=${encodeURIComponent(firstResult.cursor)}`);

    assert.equal(secondPage.statusCode, 200, secondPage.body);
    assert.equal(secondPage.json().items.length, 50);
    assert.equal(secondPage.json().items[0].id, "visit-050");
    assert.equal(typeof secondPage.json().cursor, "string");

    const largePage = await app.inject("/visits?pageSize=100");
    assert.equal(largePage.statusCode, 200, largePage.body);
    assert.equal(largePage.json().items.length, 100);
    assert.equal(typeof largePage.json().cursor, "string");

    const lastPage = await app.inject(
      `/visits?pageSize=100&cursor=${encodeURIComponent(largePage.json().cursor)}`,
    );
    assert.equal(lastPage.statusCode, 200, lastPage.body);
    assert.deepEqual(
      lastPage.json().items.map((visit: { id: string }) => visit.id),
      ["visit-100"],
    );
    assert.equal("cursor" in lastPage.json(), false);
  });

  it("rejects malformed visit cursors", async () => {
    const response = await app.inject("/visits?cursor=not-a-valid-cursor");

    assert.equal(response.statusCode, 400, response.body);
  });

  it("sorts by a supported field and keeps that order across pages", async () => {
    const firstPage = await app.inject("/visits?sortBy=occurredAt&sortDirection=asc");

    assert.equal(firstPage.statusCode, 200, firstPage.body);
    const firstResult = firstPage.json();
    assert.equal(firstResult.items[0].id, "visit-100");
    assert.equal(firstResult.items.at(-1).id, "visit-051");
    assert.equal(typeof firstResult.cursor, "string");

    const secondPage = await app.inject(
      `/visits?sortBy=occurredAt&sortDirection=asc&cursor=${encodeURIComponent(firstResult.cursor)}`,
    );

    assert.equal(secondPage.statusCode, 200, secondPage.body);
    assert.equal(secondPage.json().items[0].id, "visit-050");
    assert.equal(secondPage.json().items.at(-1).id, "visit-001");

    const changedSort = await app.inject(
      `/visits?sortBy=occurredAt&sortDirection=desc&cursor=${encodeURIComponent(firstResult.cursor)}`,
    );
    assert.equal(changedSort.statusCode, 400, changedSort.body);
  });

  it("sorts visit table relationship columns by their displayed names", async () => {
    const now = new Date().toISOString();
    const people = [
      ["sort-client-alpha", ["client"], "SortClient", "Alpha"],
      ["sort-client-zulu", ["client"], "SortClient", "Zulu"],
      ["sort-runner-alpha", ["volunteer"], "SortRunner", "Alpha"],
      ["sort-runner-zulu", ["volunteer"], "SortRunner", "Zulu"],
    ].map(([id, roles, firstName, lastName]) => {
      const { householdMembers: _householdMembers, ...person } = personSchema.parse({
        id,
        roles,
        firstName,
        lastName,
        createdAt: now,
        updatedAt: now,
      });
      return person;
    });
    await db.insertInto("people").values(people).execute();

    const visits = [
      ["sort-visit-alpha-client", "sort-client-alpha", "sort-runner-zulu"],
      ["sort-visit-zulu-client", "sort-client-zulu", "sort-runner-alpha"],
    ].map(([id, clientId, runnerId]) =>
      visitSchema.parse({
        id,
        occurredAt: now,
        performedByVolunteerId: runnerId,
        status: "completed",
        legacyId: "",
        clientId,
        administrations: [],
        createdAt: now,
        updatedAt: now,
      }),
    );
    await db.insertInto("visits").values(visits).execute();

    try {
      const clientFirstPage = await app.inject(
        "/visits?search=SortClient&sortBy=clientName&sortDirection=asc&pageSize=1",
      );
      assert.equal(clientFirstPage.statusCode, 200, clientFirstPage.body);
      assert.equal(clientFirstPage.json().items[0].id, "sort-visit-alpha-client");
      const clientSecondPage = await app.inject(
        `/visits?search=SortClient&sortBy=clientName&sortDirection=asc&pageSize=1&cursor=${encodeURIComponent(clientFirstPage.json().cursor)}`,
      );
      assert.equal(clientSecondPage.statusCode, 200, clientSecondPage.body);
      assert.equal(clientSecondPage.json().items[0].id, "sort-visit-zulu-client");

      const runnerFirstPage = await app.inject(
        "/visits?search=SortRunner&sortBy=performedByName&sortDirection=asc&pageSize=1",
      );
      assert.equal(runnerFirstPage.statusCode, 200, runnerFirstPage.body);
      assert.equal(runnerFirstPage.json().items[0].id, "sort-visit-zulu-client");
      const runnerSecondPage = await app.inject(
        `/visits?search=SortRunner&sortBy=performedByName&sortDirection=asc&pageSize=1&cursor=${encodeURIComponent(runnerFirstPage.json().cursor)}`,
      );
      assert.equal(runnerSecondPage.statusCode, 200, runnerSecondPage.body);
      assert.equal(runnerSecondPage.json().items[0].id, "sort-visit-alpha-client");
    } finally {
      await db
        .deleteFrom("visits")
        .where(
          "id",
          "in",
          visits.map(({ id }) => id),
        )
        .execute();
      await db
        .deleteFrom("people")
        .where(
          "id",
          "in",
          people.map(({ id }) => id),
        )
        .execute();
    }
  });

  it("loads only the requested visit rows", async () => {
    const visits = await persistence.visitRepository.loadRows(["visit-000"]);

    assert.deepEqual(
      visits.map(({ id }) => id),
      ["visit-000"],
    );
  });
});
