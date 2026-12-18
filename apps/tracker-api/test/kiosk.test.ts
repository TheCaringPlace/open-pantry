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
  facilitySchema,
  personSchema,
} from "@thecaringplace/open-pantry-contracts";
import {
  createPersistence,
  type PersistenceDatabase,
} from "@thecaringplace/open-pantry-persistence";
import { Kysely, sql, type Insertable } from "kysely";
import { PGliteDialect } from "kysely-pglite-dialect";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { registerTimeTrackerRoutes } from "@thecaringplace/open-pantry-tracker-api/time-tracking/routes.js";
import {
  setupTokenLifetimeSeconds,
  signTimeTrackerToken,
} from "@thecaringplace/open-pantry-api-common/time-tracking/tracker-token.js";

void describe("time tracker kiosk API", () => {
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
    await db.schema
      .createTable("facilities")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .addColumn("active", "boolean", (column) => column.notNull())
      .addColumn("timezone", "text", (column) => column.notNull())
      .addColumn("hours", "jsonb", (column) => column.notNull())
      .execute();
    await db.schema
      .createTable("people")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("userId", "text")
      .addColumn("email", "text")
      .addColumn("firstName", "text")
      .addColumn("middleName", "text")
      .addColumn("lastName", "text")
      .addColumn("birthday", "date")
      .addColumn("roles", sql`text[]`, (column) => column.notNull())
      .addColumn("birthdayMonth", "integer")
      .addColumn("birthdayDay", "integer")
      .addColumn("status", "text", (column) => column.notNull())
      .addColumn("createdBy", "text")
      .addColumn("createdAt", "timestamptz")
      .addColumn("updatedBy", "text")
      .addColumn("updatedAt", "timestamptz")
      .execute();
    await db.schema
      .createTable("timeEntries")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("personId", "text", (column) => column.notNull())
      .addColumn("clockedInAt", "text", (column) => column.notNull())
      .addColumn("clockedOutAt", "text")
      .addColumn("autoClockOutAt", "text")
      .addColumn("facilityId", "text", (column) => column.notNull())
      .addColumn("loggedTime", "double precision", (column) => column.notNull())
      .addColumn("createdBy", "text", (column) => column.notNull())
      .addColumn("createdAt", "text", (column) => column.notNull())
      .addColumn("updatedBy", "text", (column) => column.notNull())
      .addColumn("updatedAt", "text", (column) => column.notNull())
      .execute();
    await db.schema
      .createTable("volunteerBadges")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("personId", "text", (column) => column.notNull())
      .addColumn("tokenHash", "text", (column) => column.notNull())
      .addColumn("tokenCiphertext", "text", (column) => column.notNull())
      .addColumn("createdAt", "text", (column) => column.notNull())
      .addColumn("revokedAt", "text")
      .execute();

    const now = new Date().toISOString();
    const facility = facilitySchema.parse({
      id: "facility-1",
      name: "Community Pantry",
      email: null,
      services: [],
      hours: defaultFacilityHours,
      createdBy: "admin-1",
      createdAt: now,
      updatedBy: "admin-1",
      updatedAt: now,
    });
    const volunteer = personSchema.parse({
      id: "volunteer-1",
      roles: ["volunteer"],
      firstName: "Casey",
      middleName: "Morgan",
      lastName: "Volunteer",
      birthday: "1990-05-02",
      email: "casey.volunteer@example.org",
      phone: null,
      address1: null,
      address2: null,
      city: null,
      region: null,
      postalCode: null,
      status: "active",
      userId: null,
      birthdayMonth: 5,
      birthdayDay: 2,
      customFields: {},
      createdBy: "admin-1",
      createdAt: now,
      updatedBy: "admin-1",
      updatedAt: now,
    });
    await db
      .insertInto("facilities")
      .values({
        id: facility.id,
        name: facility.name,
        active: facility.active,
        timezone: facility.timezone,
        hours: facility.hours,
      })
      .execute();
    await db
      .insertInto("people")
      .values({
        id: volunteer.id,
        userId: volunteer.userId,
        roles: volunteer.roles,
        email: volunteer.email,
        firstName: volunteer.firstName,
        middleName: volunteer.middleName,
        lastName: volunteer.lastName,
        birthdayMonth: volunteer.birthdayMonth,
        birthdayDay: volunteer.birthdayDay,
        status: volunteer.status,
      })
      .execute();

    persistence = createPersistence(
      `postgres://postgres:postgres@${socketServer.getServerConn()}/postgres`,
    );

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerTimeTrackerRoutes(app, persistence);
    await app.ready();
  });

  after(async () => {
    await app.close();
    await persistence.close();
    await socketServer.stop();
    await db.destroy();
  });

  it("registers a volunteer once and makes them available to sign in and clock in", async () => {
    const trackerToken = signTimeTrackerToken({ purpose: "tracker", facilityId: "facility-1" }, 60);
    const payload = {
      facilityId: "facility-1",
      trackerToken,
      firstName: " Avery ",
      lastName: " Nguyen ",
      birthday: "1996-02-29",
    };
    const register = (details: typeof payload) =>
      app.inject({ method: "POST", url: "/time-tracking/volunteers", payload: details });

    assert.equal((await register({ ...payload, trackerToken: "invalid" })).statusCode, 401);
    assert.equal((await register({ ...payload, facilityId: "other" })).statusCode, 401);
    assert.equal((await register({ ...payload, birthday: "1997-02-29" })).statusCode, 400);

    const response = await register(payload);
    assert.equal(response.statusCode, 201, response.body);
    assert.equal(response.headers["cache-control"], "no-store");
    const { personId, sessionToken, displayName, currentEntry } = response.json();
    assert.equal(displayName, "Avery Nguyen");
    assert.equal(currentEntry, null);
    const person = await persistence.peopleRepository.getById(personId);
    assert.ok(person);
    assert.deepEqual(person.roles, ["volunteer"]);
    assert.equal(person.status, "active");
    assert.equal(person.createdBy, personId);
    assert.equal(person.birthdayMonth, 2);
    assert.equal(person.birthdayDay, 29);

    const duplicate = await register({ ...payload, lastName: "NGUYEN", birthday: "2000-02-29" });
    assert.equal(duplicate.statusCode, 409);
    assert.equal(duplicate.json().sessionToken, undefined);

    const clockIn = await app.inject({
      method: "POST",
      url: "/time-tracking/clock-in",
      payload: { sessionToken },
    });
    assert.equal(clockIn.statusCode, 200);
    const lookup = await app.inject({
      method: "POST",
      url: "/time-tracking/person-lookup",
      payload: { facilityId: "facility-1", trackerToken, lastName: "nguyen", birthday: "02-29" },
    });
    assert.equal(lookup.statusCode, 200);
    assert.equal(lookup.json().personId, personId);
    assert.equal(lookup.json().currentEntry.id, clockIn.json().timeEntry.id);
  });

  it("adds the volunteer role to a matching person and clocks them in once", async () => {
    const existing = {
      id: "client-donor-1",
      firstName: "Jamie",
      lastName: "Rivera",
      birthday: "1989-07-12",
      email: "jamie@example.org",
      roles: ["client", "donor"],
      status: "active",
      createdBy: "admin-1",
    } satisfies Insertable<PersistenceDatabase["people"]>;
    await db.insertInto("people").values(existing).execute();
    const trackerToken = signTimeTrackerToken({ purpose: "tracker", facilityId: "facility-1" }, 60);
    const register = () =>
      app.inject({
        method: "POST",
        url: "/time-tracking/volunteers",
        payload: {
          facilityId: "facility-1",
          trackerToken,
          firstName: " jamie ",
          lastName: "RIVERA",
          birthday: existing.birthday,
        },
      });

    const registered = await register();
    assert.equal(registered.statusCode, 200, registered.body);
    const { personId, currentEntry } = registered.json();
    assert.equal(personId, existing.id);
    assert.equal(currentEntry.personId, existing.id);
    assert.equal(currentEntry.facilityId, "facility-1");
    assert.equal(currentEntry.clockedOutAt, null);

    const retried = await register();
    assert.equal(retried.statusCode, 200, retried.body);
    assert.equal(retried.json().currentEntry.id, currentEntry.id);
    const people = await db
      .selectFrom("people")
      .selectAll()
      .where("lastName", "=", existing.lastName)
      .execute();
    assert.equal(people.length, 1);
    const [person] = people;
    assert.ok(person);
    assert.deepEqual(person.roles, ["client", "donor", "volunteer"]);
    assert.equal(person.email, existing.email);
    assert.equal(person.createdBy, existing.createdBy);
    assert.equal(person.updatedBy, existing.id);
    assert.equal(person.birthdayMonth, 7);
    assert.equal(person.birthdayDay, 12);
    const entries = await db
      .selectFrom("timeEntries")
      .select("id")
      .where("personId", "=", existing.id)
      .execute();
    assert.deepEqual(entries, [{ id: currentEntry.id }]);
  });

  it.each([
    { firstName: "Ambiguous", status: "active", birthdays: ["1980-06-11", "1980-06-11"] },
    { firstName: "Unverified", status: "active", birthdays: [null] },
    { firstName: "Inactive", status: "inactive", birthdays: ["1980-06-11"] },
  ])(
    "asks staff to handle $firstName records without changing them",
    async ({ firstName, status, birthdays }) => {
      const people = birthdays.map((birthday, index) => ({
        id: `${firstName}-${index}`,
        firstName,
        lastName: "Scott",
        roles: ["client"],
        status,
        birthday,
      }));
      await db.insertInto("people").values(people).execute();
      const trackerToken = signTimeTrackerToken(
        { purpose: "tracker", facilityId: "facility-1" },
        60,
      );
      const response = await app.inject({
        method: "POST",
        url: "/time-tracking/volunteers",
        payload: {
          facilityId: "facility-1",
          trackerToken,
          firstName,
          lastName: "Scott",
          birthday: "1980-06-11",
        },
      });
      assert.equal(response.statusCode, 409, response.body);
      assert.equal(response.json().sessionToken, undefined);
      const stored = await db
        .selectFrom("people")
        .select(["id", "roles"])
        .where("firstName", "=", firstName)
        .orderBy("id")
        .execute();
      assert.deepEqual(
        stored,
        people.map(({ id, roles }) => ({ id, roles })),
      );
      const entries = await db
        .selectFrom("timeEntries")
        .select("id")
        .where(
          "personId",
          "in",
          people.map(({ id }) => id),
        )
        .execute();
      assert.deepEqual(entries, []);
    },
  );

  it("sets up a tracker, verifies a volunteer, and records a shift", async () => {
    const setupCode = signTimeTrackerToken(
      { purpose: "setup", facilityId: "facility-1" },
      setupTokenLifetimeSeconds,
    );
    const facilities = await app.inject({ method: "GET", url: "/time-tracking/facilities" });
    assert.equal(facilities.statusCode, 200);
    assert.deepEqual(facilities.json(), {
      facilities: [{ id: "facility-1", name: "Community Pantry" }],
    });

    const setup = await app.inject({
      method: "POST",
      url: "/time-tracking/setup",
      payload: { facilityId: "facility-1", setupCode },
    });
    assert.equal(setup.statusCode, 200);
    const { token } = setup.json();
    assert.equal(typeof token, "string");
    assert.deepEqual(setup.json().facility, {
      id: "facility-1",
      name: "Community Pantry",
      timezone: "America/New_York",
      hours: {
        monday: { open: null, close: null },
        tuesday: { open: null, close: null },
        wednesday: { open: null, close: null },
        thursday: { open: null, close: null },
        friday: { open: null, close: null },
        saturday: { open: null, close: null },
        sunday: { open: null, close: null },
      },
    });

    const invalidPersonLookup = await app.inject({
      method: "POST",
      url: "/time-tracking/person-lookup",
      payload: {
        facilityId: "facility-1",
        lastName: "volunteer",
        birthday: "05-02",
        trackerToken: "invalid",
      },
    });
    assert.equal(invalidPersonLookup.statusCode, 401);
    const invalidTrackerBadgeLookup = await app.inject({
      method: "POST",
      url: "/time-tracking/badge-lookup",
      payload: {
        facilityId: "facility-1",
        badgeToken: "1".repeat(24),
        trackerToken: "invalid",
      },
    });
    assert.equal(invalidTrackerBadgeLookup.statusCode, 401);

    const badgeToken = "123456789012345678901234";
    await db
      .insertInto("volunteerBadges")
      .values({
        id: "badge-1",
        personId: "volunteer-1",
        tokenHash: createHash("sha256").update(badgeToken).digest("hex"),
        tokenCiphertext: "unused-by-kiosk",
        createdAt: new Date().toISOString(),
        revokedAt: null,
      })
      .execute();
    const badgeLookup = await app.inject({
      method: "POST",
      url: "/time-tracking/badge-lookup",
      payload: { facilityId: "facility-1", badgeToken, trackerToken: token },
    });
    assert.equal(badgeLookup.statusCode, 200);
    assert.equal(badgeLookup.json().displayName, "Casey Volunteer");
    assert.equal(badgeLookup.json().personId, "volunteer-1");
    assert.equal(badgeLookup.json().currentEntry, null);

    const invalidBadgeLookup = await app.inject({
      method: "POST",
      url: "/time-tracking/badge-lookup",
      payload: { facilityId: "facility-1", badgeToken: "2".repeat(24), trackerToken: token },
    });
    assert.equal(invalidBadgeLookup.statusCode, 401);
    await db
      .updateTable("volunteerBadges")
      .set({ revokedAt: new Date().toISOString() })
      .where("id", "=", "badge-1")
      .execute();
    const revokedBadgeLookup = await app.inject({
      method: "POST",
      url: "/time-tracking/badge-lookup",
      payload: { facilityId: "facility-1", badgeToken, trackerToken: token },
    });
    assert.equal(revokedBadgeLookup.statusCode, 401);

    const lookup = await app.inject({
      method: "POST",
      url: "/time-tracking/person-lookup",
      payload: {
        facilityId: "facility-1",
        lastName: "volunteer",
        birthday: "05-02",
        trackerToken: token,
      },
    });
    assert.equal(lookup.statusCode, 200);
    const { sessionToken } = lookup.json();
    assert.equal(lookup.json().displayName, "Casey Volunteer");
    assert.equal(lookup.json().currentEntry, null);

    const clockIn = await app.inject({
      method: "POST",
      url: "/time-tracking/clock-in",
      payload: { sessionToken },
    });
    assert.equal(clockIn.statusCode, 200);
    assert.equal(clockIn.json().timeEntry.personId, "volunteer-1");
    assert.equal(clockIn.json().timeEntry.clockedOutAt, null);
    assert.notEqual(clockIn.json().sessionToken, sessionToken);

    const duplicateClockIn = await app.inject({
      method: "POST",
      url: "/time-tracking/clock-in",
      payload: { sessionToken },
    });
    assert.equal(duplicateClockIn.statusCode, 409);

    const clockOut = await app.inject({
      method: "POST",
      url: "/time-tracking/clock-out",
      payload: { sessionToken: clockIn.json().sessionToken },
    });
    assert.equal(clockOut.statusCode, 200);
    assert.equal(clockOut.json().id, clockIn.json().timeEntry.id);
    assert.equal(typeof clockOut.json().clockedOutAt, "string");

    const reusedSetupCode = await app.inject({
      method: "POST",
      url: "/time-tracking/setup",
      payload: { facilityId: "facility-1", setupCode },
    });
    assert.equal(reusedSetupCode.statusCode, 200);

    const setupCodeSegments = setupCode.split(".");
    const header = setupCodeSegments.at(0);
    const payload = setupCodeSegments.at(1);
    const signature = setupCodeSegments.at(2);
    if (!header || !payload || !signature) {
      throw new Error("Expected setup code to contain three non-empty segments.");
    }
    const changedSignature = `${signature.startsWith("a") ? "b" : "a"}${signature.slice(1)}`;
    const tamperedSetupCode = await app.inject({
      method: "POST",
      url: "/time-tracking/setup",
      payload: { facilityId: "facility-1", setupCode: `${header}.${payload}.${changedSignature}` },
    });
    assert.equal(tamperedSetupCode.statusCode, 401);
  });
});
