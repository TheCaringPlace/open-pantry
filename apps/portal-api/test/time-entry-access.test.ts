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
import { allAccessPermissions } from "@thecaringplace/open-pantry-contracts";
import type { PersistenceDatabase } from "@thecaringplace/open-pantry-persistence";
import { permissionsForRole } from "@thecaringplace/open-pantry-portal-api/auth/permissions.js";
import type { PantryAuth } from "@thecaringplace/open-pantry-portal-api/auth/auth.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import { registerTimeEntryAdminRoutes } from "@thecaringplace/open-pantry-portal-api/time-tracking/admin-routes.js";
import { connectTestPersistence } from "./support/persistence.js";

describe("time-entry read access", () => {
  let pglite: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let app: PantryFastifyInstance;
  let settings: SettingsStore;
  let settingsDirectory: string;
  let currentRole = "viewer";
  let closePersistence: (() => Promise<void>) | undefined;

  before(async () => {
    pglite = new PGlite();
    db = new Kysely<PersistenceDatabase>({ dialect: new PGliteDialect(pglite) });
    await db.schema
      .createTable("user")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("firstName", "text")
      .addColumn("middleName", "text")
      .addColumn("lastName", "text")
      .execute();
    await db.schema
      .createTable("facilities")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .execute();
    await db.schema
      .createTable("people")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("userId", "text")
      .addColumn("firstName", "text")
      .addColumn("middleName", "text")
      .addColumn("lastName", "text")
      .addColumn("roles", sql`text[]`, (column) => column.notNull())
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
      .addColumn("createdBy", "text")
      .addColumn("createdAt", "text")
      .addColumn("updatedBy", "text")
      .addColumn("updatedAt", "text")
      .execute();
    await db
      .insertInto("people")
      .values([
        {
          id: "volunteer-1",
          userId: "user-1",
          roles: ["volunteer"],
          firstName: "Pat",
          middleName: "A.",
          lastName: "Volunteer",
        },
        {
          id: "volunteer-2",
          userId: "user-2",
          roles: ["volunteer", "client"],
          firstName: "Sam",
          middleName: "",
          lastName: "Helper",
        },
        {
          id: "client-only",
          roles: ["client"],
          firstName: "Casey",
          middleName: "",
          lastName: "Client",
        },
      ])
      .execute();
    await db
      .insertInto("user")
      .values([
        { id: "user-1", firstName: "Pat", middleName: "A.", lastName: "Volunteer" },
        { id: "user-2", firstName: "Sam", middleName: "", lastName: "Helper" },
      ])
      .execute();
    await db
      .insertInto("facilities")
      .values([
        { id: "facility-1", name: "North Pantry" },
        { id: "facility-2", name: "South Pantry" },
      ])
      .execute();
    await db
      .insertInto("timeEntries")
      .values([
        {
          id: "entry-own",
          personId: "volunteer-1",
          clockedInAt: "2026-12-01T10:00:00.000Z",
          clockedOutAt: null,
          autoClockOutAt: null,
          facilityId: "facility-1",
          loggedTime: 0,
          createdBy: "user-1",
          createdAt: "2026-12-01T10:00:00.000Z",
          updatedBy: "user-1",
          updatedAt: "2026-12-01T10:00:00.000Z",
        },
        {
          id: "entry-own-closed",
          personId: "volunteer-1",
          clockedInAt: "2026-12-01T07:00:00.000Z",
          clockedOutAt: "2026-12-01T09:30:00.000Z",
          autoClockOutAt: null,
          facilityId: "facility-1",
          loggedTime: 2.5,
          createdBy: "user-1",
          createdAt: "2026-12-01T07:00:00.000Z",
          updatedBy: "user-1",
          updatedAt: "2026-12-01T09:30:00.000Z",
        },
        {
          id: "entry-other",
          personId: "volunteer-2",
          clockedInAt: "2026-12-01T11:00:00.000Z",
          clockedOutAt: null,
          autoClockOutAt: null,
          facilityId: "facility-2",
          loggedTime: 0,
          createdBy: "user-2",
          createdAt: "2026-12-01T11:00:00.000Z",
          updatedBy: "user-2",
          updatedAt: "2026-12-01T11:00:00.000Z",
        },
        {
          id: "entry-other-closed",
          personId: "volunteer-2",
          clockedInAt: "2026-12-01T08:00:00.000Z",
          clockedOutAt: "2026-12-01T13:00:00.000Z",
          autoClockOutAt: null,
          facilityId: "facility-2",
          loggedTime: 5,
          createdBy: "user-2",
          createdAt: "2026-12-01T08:00:00.000Z",
          updatedBy: "user-2",
          updatedAt: "2026-12-01T13:00:00.000Z",
        },
      ])
      .execute();

    const fakeAuth = {
      api: {
        getSession: async () => ({
          user: { id: "user-1", name: "Test User", email: "test@example.com" },
        }),
      },
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const auth = fakeAuth as unknown as PantryAuth;
    const connected = await connectTestPersistence(pglite, async () => ({
      role: currentRole,
      colorMode: "system",
      emailVerified: true,
      status: "active",
    }));
    const { persistence } = connected;
    closePersistence = connected.close;
    settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-time-entry-access-test-"));
    settings = new SettingsStore(settingsDirectory);
    await settings.initialize();
    await settings.writeRoleAccess({
      roles: [
        { id: "volunteer", label: "Volunteer", permissions: [] },
        { id: "viewer", label: "Viewer", permissions: ["readContent"] },
        { id: "manager", label: "Manager", permissions: ["readContent", "writeContent"] },
        {
          id: "user_manager",
          label: "User manager",
          permissions: ["readContent", "writeContent", "manageUsers"],
        },
        {
          id: "reporter",
          label: "Reporter",
          permissions: ["viewReports"],
        },
      ],
    });

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerTimeEntryAdminRoutes(app, auth, persistence, settings);
    await app.ready();
  });

  after(async () => {
    await app.close();
    await closePersistence?.();
    await db.destroy();
    await rm(settingsDirectory, { recursive: true, force: true });
  });

  it("limits read-only users to their own entries, including targeted reads", async () => {
    currentRole = "viewer";
    const list = await app.inject("/time-entries");
    assert.equal(list.statusCode, 200);
    assert.deepEqual(
      list.json().items.map((entry: { id: string }) => entry.id),
      ["entry-own", "entry-own-closed"],
    );
    assert.equal(list.json().items[0].personName, "Pat A. Volunteer");
    assert.equal(list.json().items[0].facilityName, "North Pantry");
    assert.equal((await app.inject("/time-entries?personId=volunteer-2")).statusCode, 403);
    const ownTotal = await app.inject("/time-entry-total?personId=volunteer-1");
    assert.equal(ownTotal.statusCode, 200);
    assert.deepEqual(ownTotal.json(), { totalHours: 2.5 });
    assert.equal((await app.inject("/time-entry-total?personId=volunteer-2")).statusCode, 403);

    assert.equal((await app.inject("/time-entries/entry-own")).statusCode, 200);
    assert.equal((await app.inject("/time-entries/entry-other")).statusCode, 404);
  });

  it("ignores unsupported sort fields for time-entry lists", async () => {
    currentRole = "viewer";

    for (const [path, query] of [
      ["/time-entries", "sortBy=personId"],
      ["/my-time-entries", "sortDirection=asc"],
    ] as const) {
      const standard = await app.inject(path);
      const withExtra = await app.inject(`${path}?${query}`);
      assert.equal(standard.statusCode, 200, standard.body);
      assert.equal(withExtra.statusCode, 200, withExtra.body);
      assert.deepEqual(withExtra.json(), standard.json());
    }
  });

  it("lets authenticated users view only their own entries without content access", async () => {
    currentRole = "volunteer";
    const list = await app.inject("/my-time-entries?personId=volunteer-2");
    assert.equal(list.statusCode, 200);
    assert.deepEqual(
      list.json().items.map((entry: { id: string }) => entry.id),
      ["entry-own", "entry-own-closed"],
    );
    const total = await app.inject("/my-time-total");
    assert.equal(total.statusCode, 200);
    assert.deepEqual(total.json(), { totalHours: 2.5 });
  });

  it("allows user managers to view another volunteer's total hours", async () => {
    currentRole = "user_manager";
    const total = await app.inject("/time-entry-total?personId=volunteer-2");
    assert.equal(total.statusCode, 200);
    assert.deepEqual(total.json(), { totalHours: 5 });
  });

  it("lets authenticated users create, update, and delete entries for their linked volunteer", async () => {
    currentRole = "volunteer";
    const body = {
      personId: "volunteer-1",
      facilityId: "facility-1",
      clockedInAt: "2026-12-02T08:00:00.000Z",
      clockedOutAt: null,
      autoClockOutAt: null,
    };
    const created = await app.inject({
      method: "POST",
      url: "/my-time-entries",
      payload: body,
    });
    assert.equal(created.statusCode, 201, created.body);
    const createdEntry = created.json<{ id: string; personId: string }>();
    const entryId = createdEntry.id;
    assert.equal(createdEntry.personId, "volunteer-1");

    const updated = await app.inject({
      method: "PATCH",
      url: `/my-time-entries/${entryId}`,
      payload: { clockedOutAt: "2026-12-02T09:04:00.000Z" },
    });
    assert.equal(updated.statusCode, 200, updated.body);
    assert.equal(updated.json().loggedTime, 1);

    const durationOverride = await app.inject({
      method: "PATCH",
      url: `/my-time-entries/${entryId}`,
      payload: { loggedTime: 1.5 },
    });
    assert.equal(durationOverride.statusCode, 200, durationOverride.body);
    assert.equal(durationOverride.json().loggedTime, 1.5);
    assert.equal(
      (await app.inject({ method: "GET", url: "/my-time-entries/entry-other" })).statusCode,
      404,
    );

    assert.equal(
      (await app.inject({ method: "DELETE", url: `/my-time-entries/${entryId}` })).statusCode,
      204,
    );
    assert.equal(
      (await app.inject({ method: "DELETE", url: "/my-time-entries/entry-other" })).statusCode,
      404,
    );
  });

  it("gives the built-in Admin every permission without a role mapping", async () => {
    currentRole = "admin";
    const roleAccess = await settings.readRoleAccess();
    assert.equal(
      roleAccess.roles.some((role) => role.id === "admin"),
      false,
    );
    assert.deepEqual(permissionsForRole(roleAccess, "admin"), allAccessPermissions);
    assert.deepEqual(permissionsForRole(roleAccess, "reporter"), ["viewReports"]);

    const list = await app.inject("/time-entries");
    assert.equal(list.statusCode, 200);
    assert.equal(list.json().items.length, 4);
  });

  it("does not allow write access alone to access other users' entries", async () => {
    currentRole = "manager";
    const list = await app.inject("/time-entries");
    assert.equal(list.statusCode, 200);
    assert.deepEqual(
      list.json().items.map((entry: { id: string }) => entry.id),
      ["entry-own", "entry-own-closed"],
    );
    assert.equal((await app.inject("/time-entries?personId=volunteer-2")).statusCode, 403);
    assert.equal((await app.inject("/time-entries/entry-other")).statusCode, 404);

    const body = {
      personId: "volunteer-2",
      facilityId: "facility-2",
      clockedInAt: "2026-12-02T08:00:00.000Z",
      clockedOutAt: "2026-12-02T09:00:00.000Z",
      autoClockOutAt: null,
    };
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/time-entries",
          payload: body,
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await app.inject({
          method: "PATCH",
          url: "/time-entries/entry-own",
          payload: body,
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await app.inject({
          method: "PATCH",
          url: "/time-entries/entry-other",
          payload: { ...body, personId: "volunteer-1", facilityId: "facility-1" },
        })
      ).statusCode,
      404,
    );
    assert.equal(
      (await app.inject({ method: "DELETE", url: "/time-entries/entry-other" })).statusCode,
      404,
    );
  });

  it("allows user managers to access other users' entries", async () => {
    currentRole = "user_manager";
    const list = await app.inject("/time-entries");
    assert.equal(list.statusCode, 200);
    assert.deepEqual(
      list.json().items.map((entry: { id: string }) => entry.id),
      ["entry-own", "entry-other", "entry-other-closed", "entry-own-closed"],
    );
    assert.equal(list.json().items[1].personName, "Sam Helper");
    assert.equal(list.json().items[1].facilityName, "South Pantry");
    assert.equal((await app.inject("/time-entries/entry-other")).statusCode, 200);
  });

  it("preserves an explicitly supplied logged-time value on administrator-created entries", async () => {
    currentRole = "user_manager";
    const created = await app.inject({
      method: "POST",
      url: "/time-entries",
      payload: {
        personId: "volunteer-2",
        facilityId: "facility-2",
        clockedInAt: "2026-12-02T08:00:00.000Z",
        clockedOutAt: "2026-12-02T09:00:00.000Z",
        autoClockOutAt: null,
        loggedTime: 2.25,
      },
    });

    assert.equal(created.statusCode, 201, created.body);
    assert.equal(created.json().loggedTime, 2.25);
  });

  it("rejects administrator-created entries for people without the volunteer role", async () => {
    currentRole = "user_manager";
    const created = await app.inject({
      method: "POST",
      url: "/time-entries",
      payload: {
        personId: "client-only",
        facilityId: "facility-2",
        clockedInAt: "2026-12-03T08:00:00.000Z",
        clockedOutAt: "2026-12-03T09:00:00.000Z",
        autoClockOutAt: null,
      },
    });

    assert.equal(created.statusCode, 400, created.body);
    assert.match(created.json().detail, /volunteer role/);
  });

  it("orders open entries first, then by most recent clock-out across pages", async () => {
    currentRole = "manager";
    const additionalEntries = Array.from({ length: 51 }, (_, index) => {
      const clockedOutAt = new Date(Date.UTC(2027, 0, index + 1, 12)).toISOString();
      return {
        id: `pagination-${String(index).padStart(2, "0")}`,
        personId: "volunteer-1",
        clockedInAt: new Date(Date.parse(clockedOutAt) - 3_600_000).toISOString(),
        clockedOutAt,
        autoClockOutAt: null,
        facilityId: "facility-1",
        loggedTime: 1,
        createdBy: "user-1",
        createdAt: clockedOutAt,
        updatedBy: "user-1",
        updatedAt: clockedOutAt,
      };
    });
    await db.insertInto("timeEntries").values(additionalEntries).execute();

    const firstPage = await app.inject("/time-entries?personId=volunteer-1");
    assert.equal(firstPage.statusCode, 200);
    const firstPageResult = firstPage.json();
    assert.equal(firstPageResult.items.length, 50);
    assert.equal(firstPageResult.items[0].id, "entry-own");
    assert.equal(firstPageResult.items[1].id, "pagination-50");

    const secondPage = await app.inject(
      `/time-entries?personId=volunteer-1&cursor=${encodeURIComponent(firstPageResult.cursor)}`,
    );
    assert.equal(secondPage.statusCode, 200);
    const allItems = [...firstPageResult.items, ...secondPage.json().items];
    assert.deepEqual(
      allItems.map((entry: { id: string }) => entry.id),
      [
        "entry-own",
        ...Array.from(
          { length: 51 },
          (_, index) => `pagination-${String(50 - index).padStart(2, "0")}`,
        ),
        "entry-own-closed",
      ],
    );
  });
});
