import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { afterAll as after, beforeAll as before, describe, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "@fastify/type-provider-zod";
import Fastify from "fastify";
import {
  defaultFacilityHours,
  resolveForms,
  timeTrackerSetupResponseSchema,
} from "@thecaringplace/open-pantry-contracts";
import {
  createPersistence,
  type PersistenceDatabase,
} from "@thecaringplace/open-pantry-persistence";
import { Kysely, sql } from "kysely";
import { PGliteDialect } from "kysely-pglite-dialect";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import {
  signTimeTrackerToken,
  setupTokenLifetimeSeconds,
} from "@thecaringplace/open-pantry-api-common/time-tracking/tracker-token.js";
import { registerClientKioskRoutes } from "@thecaringplace/open-pantry-tracker-api/client-kiosk/routes.js";

describe("client visit kiosk API", () => {
  let pglite: PGlite;
  let socketServer: PGLiteSocketServer;
  let persistence: ReturnType<typeof createPersistence>;
  let db: Kysely<PersistenceDatabase>;
  let app: PantryFastifyInstance;

  before(async () => {
    pglite = new PGlite();
    socketServer = new PGLiteSocketServer({ db: pglite, port: 0, maxConnections: 10 });
    await socketServer.start();
    db = new Kysely<PersistenceDatabase>({ dialect: new PGliteDialect(pglite) });
    await sql`create table facilities (
      id text primary key, name text not null, active boolean not null,
      timezone text not null, hours jsonb not null
    )`.execute(db);
    await sql`create table people (
      id text primary key, "firstName" text, "middleName" text, "lastName" text,
      roles text[] not null
    )`.execute(db);
    await sql`create table "clientBadges" (
      id text primary key, "personId" text not null, "tokenHash" text not null,
      "tokenCiphertext" text not null, "createdAt" text not null, "revokedAt" text
    )`.execute(db);
    await sql`create table "serviceDefinitions" (id text primary key, name text not null, active boolean not null)`.execute(
      db,
    );
    await sql`create table visits (
      id text primary key, "occurredAt" text not null, "performedByVolunteerId" text,
      status text not null, "legacyId" text not null, "clientId" text not null,
      administrations jsonb not null, "clientSnapshot" jsonb, "customFields" jsonb not null,
      "createdBy" text not null, "createdAt" text not null,
      "updatedBy" text not null, "updatedAt" text not null
    )`.execute(db);
    await db
      .insertInto("facilities")
      .values({
        id: "facility-1",
        name: "Community Pantry",
        active: true,
        timezone: "America/New_York",
        hours: defaultFacilityHours,
      })
      .execute();
    await db
      .insertInto("people")
      .values([
        {
          id: "client-1",
          firstName: "Jamie",
          middleName: "",
          lastName: "Client",
          roles: ["client"],
        },
        {
          id: "volunteer-1",
          firstName: "Alex",
          middleName: "",
          lastName: "Volunteer",
          roles: ["volunteer"],
        },
      ])
      .execute();
    await db
      .insertInto("serviceDefinitions")
      .values({ id: "food-box", name: "Food box", active: true })
      .execute();

    persistence = createPersistence(
      `postgres://postgres:postgres@${socketServer.getServerConn()}/postgres`,
    );

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    const forms = resolveForms({
      forms: [
        {
          entityType: "visit",
          overrides: [],
          customFields: [
            { key: "kiosk_note", label: "Kiosk note", fieldType: "text", options: [] },
          ],
        },
      ],
    });
    registerClientKioskRoutes(app, persistence, { read: async () => forms });
    await app.ready();
  });

  after(async () => {
    await app.close();
    await persistence.close();
    await socketServer.stop();
    await db.destroy();
  });

  it("sets up the kiosk, accepts only client badges, and starts then completes visits", async () => {
    const setupCode = signTimeTrackerToken(
      { purpose: "setup", facilityId: "facility-1" },
      setupTokenLifetimeSeconds,
    );
    const setup = await app.inject({
      method: "POST",
      url: "/client-kiosk/setup",
      payload: { facilityId: "facility-1", setupCode },
    });
    assert.equal(setup.statusCode, 200);
    const { token: trackerToken } = timeTrackerSetupResponseSchema.parse(setup.json());

    const badgeToken = "123456789012345678901234";
    await db
      .insertInto("clientBadges")
      .values({
        id: "client-badge-1",
        personId: "client-1",
        tokenHash: createHash("sha256").update(badgeToken).digest("hex"),
        tokenCiphertext: "unused-by-kiosk",
        createdAt: new Date().toISOString(),
        revokedAt: null,
      })
      .execute();
    const services = await app.inject({
      method: "POST",
      url: "/client-kiosk/services",
      payload: { facilityId: "facility-1", trackerToken },
    });
    assert.equal(services.statusCode, 200);
    assert.deepEqual(services.json().services, [{ id: "food-box", name: "Food box" }]);
    assert.ok(
      services.json().forms.visit.some((field: { key: string }) => field.key === "kiosk_note"),
    );

    const volunteerBadgeLookup = await app.inject({
      method: "POST",
      url: "/client-kiosk/badge-lookup",
      payload: { facilityId: "facility-1", badgeToken: "9".repeat(24), trackerToken },
    });
    assert.equal(volunteerBadgeLookup.statusCode, 401);

    const lookup = await app.inject({
      method: "POST",
      url: "/client-kiosk/badge-lookup",
      payload: { facilityId: "facility-1", badgeToken, trackerToken },
    });
    assert.equal(lookup.statusCode, 200);
    assert.equal(lookup.json().displayName, "Jamie Client");
    assert.equal(lookup.json().currentVisit, null);

    const start = await app.inject({
      method: "POST",
      url: "/client-kiosk/start-visit",
      payload: {
        sessionToken: lookup.json().sessionToken,
        occurredAt: new Date().toISOString(),
        legacyId: "",
        customFields: { kiosk_note: "Client entered note" },
        administrations: [
          {
            serviceId: "food-box",
            serviceName: "Food box",
            quantity: 1,
            comments: "",
            customFields: {},
          },
        ],
      },
    });
    assert.equal(start.statusCode, 200);
    assert.equal(start.json().visit.status, "in_progress");
    assert.equal(start.json().visit.administrations[0].serviceName, "Food box");
    assert.deepEqual(start.json().visit.customFields, { kiosk_note: "Client entered note" });

    const duplicateStart = await app.inject({
      method: "POST",
      url: "/client-kiosk/start-visit",
      payload: {
        sessionToken: lookup.json().sessionToken,
        occurredAt: new Date().toISOString(),
        legacyId: "",
        administrations: [],
      },
    });
    assert.equal(duplicateStart.statusCode, 409);

    const currentVisit = await app.inject({
      method: "POST",
      url: "/client-kiosk/badge-lookup",
      payload: { facilityId: "facility-1", badgeToken, trackerToken },
    });
    assert.equal(currentVisit.statusCode, 200);
    assert.equal(currentVisit.json().currentVisit.id, start.json().visit.id);
    const complete = await app.inject({
      method: "POST",
      url: "/client-kiosk/complete-visit",
      payload: { sessionToken: currentVisit.json().sessionToken },
    });
    assert.equal(complete.statusCode, 200);
    const storedVisit = await db
      .selectFrom("visits")
      .select("status")
      .where("id", "=", start.json().visit.id)
      .executeTakeFirstOrThrow();
    assert.equal(storedVisit.status, "completed");
  });
});
