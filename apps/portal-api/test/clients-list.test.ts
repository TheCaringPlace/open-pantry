import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { validatorCompiler, type ZodTypeProvider } from "@fastify/type-provider-zod";
import { householdSchema, personSchema } from "@thecaringplace/open-pantry-contracts";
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
import { registerHouseholdRoutes } from "@thecaringplace/open-pantry-portal-api/households/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import { registerPeopleRoutes } from "@thecaringplace/open-pantry-portal-api/people/routes.js";

describe("people list API", () => {
  let database: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let app: PantryFastifyInstance;
  let settingsDirectory: string;
  let currentRole = "admin";

  before(async () => {
    database = new PGlite();
    db = new Kysely<PersistenceDatabase>({ dialect: new PGliteDialect(database) });
    await database.exec(applicationSchemaSql);

    const now = new Date().toISOString();
    for (const [id, displayName] of [
      ["household-1", "First household"],
      ["household-2", "Second household"],
    ]) {
      const household = householdSchema.parse({
        id,
        displayName,
        totalIndividuals: 1,
        incomeBand: null,
        createdBy: null,
        createdAt: now,
        updatedBy: null,
        updatedAt: now,
      });
      await db.insertInto("households").values(household).execute();
    }

    for (const [id, householdId, firstName] of [
      ["client-1", "household-1", "Household"],
      ["client-2", "household-2", "Other"],
    ]) {
      const client = personSchema.parse({
        id,
        roles: ["client"],
        firstName,
        middleName: "",
        lastName: "Member",
        birthday: null,
        gender: null,
        nationalityRace: null,
        maritalStatus: null,
        veteran: false,
        disabled: false,
        householdId,
        facilityId: null,
        legacyId: null,
        email: null,
        phone: null,
        okToText: false,
        primaryLanguage: "en",
        createdBy: null,
        createdAt: now,
        updatedBy: null,
        updatedAt: now,
        customFields: {},
      });
      await db.insertInto("people").values(client).execute();
    }
    await db
      .insertInto("people")
      .values(
        personSchema.parse({
          id: "person-both",
          firstName: "Alex",
          lastName: "VolunteerClient",
          roles: ["client", "volunteer"],
          createdAt: now,
          updatedAt: now,
        }),
      )
      .execute();
    await db
      .insertInto("people")
      .values(
        personSchema.parse({
          id: "volunteer-only",
          firstName: "Volunteer",
          lastName: "Only",
          roles: ["volunteer"],
          createdAt: now,
          updatedAt: now,
        }),
      )
      .execute();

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
    const fakePool = { query: async () => ({ rows: [{ role: currentRole }] }) };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const pool = fakePool as unknown as Persistence["pool"];
    const persistence: Persistence = {
      db,
      pool,
      checkConnection: async () => undefined,
      ensureSchema: async () => undefined,
      close: async () => undefined,
    };

    settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-clients-test-"));
    const settings = new SettingsStore(settingsDirectory);
    await settings.initialize();

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(() => (data) => JSON.stringify(data) ?? "null");
    registerHouseholdRoutes(app, auth, persistence, settings);
    registerPeopleRoutes(app, auth, persistence, settings);
    await settings.writeRoleAccess({
      roles: [
        { id: "viewer", label: "Viewer", permissions: ["readContent"] },
        { id: "user-manager", label: "User manager", permissions: ["manageUsers"] },
      ],
    });
    await app.ready();
  });

  after(async () => {
    await app?.close();
    await db?.destroy();
    if (settingsDirectory) {
      await rm(settingsDirectory, { recursive: true, force: true });
    }
  });

  it("filters clients to the requested household", async () => {
    const allClientsResponse = await app.inject("/people?role=client");
    assert.equal(allClientsResponse.statusCode, 200, allClientsResponse.body);
    assert.deepEqual(
      allClientsResponse
        .json()
        .items.map((client: { id: string; householdName: string }) => [
          client.id,
          client.householdName,
        ]),
      [
        ["client-1", "First household"],
        ["client-2", "Second household"],
        ["person-both", null],
      ],
    );

    const response = await app.inject("/people?householdId=household-1");

    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(
      response.json().items.map((client: { id: string }) => client.id),
      ["client-1"],
    );
  });

  it("limits people reads to clients without operations access", async () => {
    currentRole = "viewer";

    const listResponse = await app.inject("/people?role=volunteer");
    assert.equal(listResponse.statusCode, 200, listResponse.body);
    assert.deepEqual(
      listResponse.json().items.map((person: { id: string }) => person.id),
      ["client-1", "client-2", "person-both"],
    );

    const volunteerResponse = await app.inject("/people/volunteer-only");
    assert.equal(volunteerResponse.statusCode, 404, volunteerResponse.body);

    const searchResponse = await app.inject("/people/search?search=Only");
    assert.equal(searchResponse.statusCode, 200, searchResponse.body);
    assert.deepEqual(searchResponse.json().people, []);
  });

  it("does not expose volunteer associations to user managers without operations access", async () => {
    currentRole = "user-manager";

    const response = await app.inject("/users/target-user/person");
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json(), { person: null });

    const associateResponse = await app.inject({
      method: "PUT",
      url: "/users/target-user/person",
      payload: { personId: "volunteer-only" },
    });
    assert.equal(associateResponse.statusCode, 403, associateResponse.body);
  });

  it("searches the unified people directory and retains multiple participation roles", async () => {
    currentRole = "admin";
    const response = await app.inject("/people/search?search=Alex");

    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json(), {
      people: [
        {
          id: "person-both",
          firstName: "Alex",
          middleName: "",
          lastName: "VolunteerClient",
          roles: ["client", "volunteer"],
        },
      ],
      hasMore: false,
    });
  });

  it("creates a person once with multiple participation roles", async () => {
    currentRole = "admin";
    const response = await app.inject({
      method: "POST",
      url: "/people",
      payload: {
        firstName: "Dana",
        middleName: "",
        lastName: "TwoRoles",
        roles: ["client", "volunteer"],
        householdId: "household-1",
        primaryLanguage: "en",
        status: "active",
      },
    });

    assert.equal(response.statusCode, 201, response.body);
    const person = response.json();
    assert.deepEqual(person.roles, ["client", "volunteer"]);
    assert.equal(person.householdId, "household-1");
    assert.equal(person.status, "active");
    assert.ok(
      await db.selectFrom("people").select("id").where("id", "=", person.id).executeTakeFirst(),
    );
    assert.ok(
      await db.selectFrom("people").select("id").where("id", "=", person.id).executeTakeFirst(),
    );
  });
});
