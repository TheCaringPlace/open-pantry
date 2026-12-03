import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { validatorCompiler, type ZodTypeProvider } from "@fastify/type-provider-zod";
import { clientSchema, householdSchema } from "@thecaringplace/open-pantry-contracts";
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
import { registerClientRoutes } from "@thecaringplace/open-pantry-portal-api/clients/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";

describe("client list API", () => {
  let database: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let app: PantryFastifyInstance;
  let settingsDirectory: string;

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
      const client = clientSchema.parse({
        id,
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
      await db.insertInto("clients").values(client).execute();
    }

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
    const fakePool = { query: async () => ({ rows: [{ role: "admin" }] }) };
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
    registerClientRoutes(app, auth, persistence, settings);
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
    const allClientsResponse = await app.inject("/clients");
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
      ],
    );

    const response = await app.inject("/clients?householdId=household-1");

    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(
      response.json().items.map((client: { id: string }) => client.id),
      ["client-1"],
    );
  });
});
