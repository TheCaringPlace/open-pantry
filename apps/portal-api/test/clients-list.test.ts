import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { validatorCompiler, type ZodTypeProvider } from "@fastify/type-provider-zod";
import { householdMemberSchema, personSchema } from "@thecaringplace/open-pantry-contracts";
import {
  applicationSchemaSql,
  type PersistenceDatabase,
} from "@thecaringplace/open-pantry-persistence";
import Fastify from "fastify";
import { Kysely } from "kysely";
import { PGliteDialect } from "kysely-pglite-dialect";
import { afterAll as after, beforeAll as before, describe, it } from "vitest";
import type { PantryAuth } from "@thecaringplace/open-pantry-portal-api/auth/auth.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import { registerPeopleRoutes } from "@thecaringplace/open-pantry-portal-api/people/routes.js";
import { connectTestPersistence } from "./support/persistence.js";

describe("people list API", () => {
  let database: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let app: PantryFastifyInstance;
  let settingsDirectory: string;
  let currentRole = "admin";
  let closePersistence: (() => Promise<void>) | undefined;

  before(async () => {
    database = new PGlite();
    db = new Kysely<PersistenceDatabase>({ dialect: new PGliteDialect(database) });
    await database.exec(applicationSchemaSql);
    await database.exec(
      `insert into facilities (id, name, services, hours) values ('facility-1', 'Test facility', '[]', '{}')`,
    );

    const now = new Date().toISOString();
    for (const [id, firstName] of [
      ["client-1", "Household"],
      ["client-2", "Other"],
    ]) {
      const { householdMembers: _householdMembers, ...client } = personSchema.parse({
        id,
        roles: ["client"],
        firstName,
        middleName: "",
        lastName: "Member",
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
    }
    await db
      .insertInto("householdMembers")
      .values(
        householdMemberSchema.parse({
          id: "member-1",
          personId: "client-1",
          name: "Additional household member",
          dateOfBirth: null,
          gender: null,
          raceEthnicity: null,
          relation: "child",
          active: true,
          createdBy: null,
          createdAt: now,
          updatedBy: null,
          updatedAt: now,
        }),
      )
      .execute();
    await db
      .insertInto("people")
      .values(
        (({ householdMembers: _householdMembers, ...person }) => person)(
          personSchema.parse({
            id: "person-both",
            firstName: "Alex",
            lastName: "VolunteerClient",
            roles: ["client", "volunteer"],
            createdAt: now,
            updatedAt: now,
          }),
        ),
      )
      .execute();
    await db
      .insertInto("people")
      .values(
        (({ householdMembers: _householdMembers, ...person }) => person)(
          personSchema.parse({
            id: "volunteer-only",
            firstName: "Volunteer",
            lastName: "Only",
            roles: ["volunteer"],
            createdAt: now,
            updatedAt: now,
          }),
        ),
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
    const connected = await connectTestPersistence(database, async () => ({
      role: currentRole,
      colorMode: "system",
      emailVerified: true,
      status: "active",
    }));
    const { persistence } = connected;
    closePersistence = connected.close;

    settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-clients-test-"));
    const settings = new SettingsStore(settingsDirectory);
    await settings.initialize();

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(() => (data) => JSON.stringify(data));
    registerPeopleRoutes(app, auth, persistence, settings);
    await settings.writeRoleAccess({
      roles: [
        { id: "viewer", label: "Viewer", permissions: ["readContent"] },
        { id: "writer", label: "Writer", permissions: ["readContent", "writeContent"] },
        { id: "user-manager", label: "User manager", permissions: ["manageUsers"] },
        { id: "fundraiser", label: "Fundraiser", permissions: ["manageFundraising"] },
      ],
    });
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

  it("lists people without household filtering and returns household members inline", async () => {
    const allClientsResponse = await app.inject("/people?role=client");
    assert.equal(allClientsResponse.statusCode, 200, allClientsResponse.body);
    assert.deepEqual(
      allClientsResponse.json().items.map((client: { id: string }) => client.id),
      ["client-1", "client-2", "person-both"],
    );
    const personResponse = await app.inject("/people/client-1");
    assert.equal(personResponse.statusCode, 200, personResponse.body);
    assert.equal(personResponse.json().householdMembers[0].name, "Additional household member");
  });

  it("matches directory searches across first and last names", async () => {
    const now = new Date().toISOString();
    const { householdMembers: _householdMembers, ...person } = personSchema.parse({
      id: "search-full-name",
      firstName: "Sarah",
      lastName: "Klco",
      roles: ["client"],
      createdAt: now,
      updatedAt: now,
    });
    await db.insertInto("people").values(person).execute();

    try {
      const response = await app.inject("/people?search=Sarah%20Klco");

      assert.equal(response.statusCode, 200, response.body);
      assert.deepEqual(
        response.json().items.map((result: { id: string }) => result.id),
        ["search-full-name"],
      );
    } finally {
      await db.deleteFrom("people").where("id", "=", "search-full-name").execute();
    }
  });

  it("keeps native null sort order and cursor pagination for last names", async () => {
    const now = new Date().toISOString();
    const people = [
      ["cursor-sort-alpha", "Alpha"],
      ["cursor-sort-beta", "Beta"],
      ["cursor-sort-null-a", null],
      ["cursor-sort-null-b", null],
    ].map(([id, lastName]) => {
      const { householdMembers: _householdMembers, ...person } = personSchema.parse({
        id,
        firstName: "CursorSort",
        lastName,
        roles: ["client"],
        createdAt: now,
        updatedAt: now,
      });
      return person;
    });
    await db.insertInto("people").values(people).execute();

    try {
      for (const [direction, expectedIds] of [
        [
          "asc",
          ["cursor-sort-alpha", "cursor-sort-beta", "cursor-sort-null-a", "cursor-sort-null-b"],
        ],
        [
          "desc",
          ["cursor-sort-null-a", "cursor-sort-null-b", "cursor-sort-beta", "cursor-sort-alpha"],
        ],
      ] as const) {
        const ids: string[] = [];
        let cursor: string | undefined;
        do {
          const query = new URLSearchParams({
            role: "client",
            search: "CursorSort",
            sortBy: "lastName",
            sortDirection: direction,
            pageSize: "2",
          });
          if (cursor) {
            query.set("cursor", cursor);
          }
          const response = await app.inject(`/people?${query}`);
          assert.equal(response.statusCode, 200, response.body);
          const body = response.json();
          ids.push(...body.items.map((person: { id: string }) => person.id));
          cursor = body.cursor;
        } while (cursor);

        assert.deepEqual(ids, expectedIds);
      }

      const updatedAtIds: string[] = [];
      let updatedAtCursor: string | undefined;
      do {
        const query = new URLSearchParams({
          role: "client",
          search: "CursorSort",
          sortBy: "updatedAt",
          sortDirection: "desc",
          pageSize: "2",
        });
        if (updatedAtCursor) {
          query.set("cursor", updatedAtCursor);
        }
        const response = await app.inject(`/people?${query}`);
        assert.equal(response.statusCode, 200, response.body);
        const body = response.json();
        updatedAtIds.push(...body.items.map((person: { id: string }) => person.id));
        updatedAtCursor = body.cursor;
      } while (updatedAtCursor);

      assert.deepEqual(updatedAtIds, [
        "cursor-sort-alpha",
        "cursor-sort-beta",
        "cursor-sort-null-a",
        "cursor-sort-null-b",
      ]);
    } finally {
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

  it("does not sort by unsupported custom fields", async () => {
    const now = new Date().toISOString();
    const people = [
      ["custom-sort-low", 2],
      ["custom-sort-high", 10],
      ["custom-sort-middle", 5],
    ].map(([id, rank]) => {
      const { householdMembers: _householdMembers, ...person } = personSchema.parse({
        id,
        firstName: id,
        lastName: "Custom sort",
        roles: ["client"],
        customFields: { rank },
        createdAt: now,
        updatedAt: now,
      });
      return person;
    });
    await db.insertInto("people").values(people).execute();

    try {
      const firstPage = await app.inject(
        "/people?role=client&search=Custom%20sort&sortBy=customFields.rank&sortType=number&sortDirection=asc&pageSize=2",
      );

      assert.equal(firstPage.statusCode, 200, firstPage.body);
      assert.deepEqual(
        firstPage.json().items.map((person: { id: string }) => person.id),
        ["custom-sort-high", "custom-sort-low"],
      );
      assert.equal(typeof firstPage.json().cursor, "string");

      const secondPage = await app.inject(
        `/people?role=client&search=Custom%20sort&sortBy=customFields.rank&sortType=number&sortDirection=asc&pageSize=2&cursor=${encodeURIComponent(firstPage.json().cursor)}`,
      );

      assert.equal(secondPage.statusCode, 200, secondPage.body);
      assert.deepEqual(
        secondPage.json().items.map((person: { id: string }) => person.id),
        ["custom-sort-middle"],
      );
    } finally {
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

  it("limits people reads to clients without operations access", async () => {
    currentRole = "viewer";

    const listResponse = await app.inject("/people?role=volunteer");
    assert.equal(listResponse.statusCode, 200, listResponse.body);
    assert.deepEqual(listResponse.json().items, []);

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
        householdMembers: [
          {
            name: "Dana's child",
            dateOfBirth: null,
            gender: null,
            raceEthnicity: null,
            relation: "child",
            active: true,
          },
        ],
        status: "active",
      },
    });

    assert.equal(response.statusCode, 201, response.body);
    const person = response.json();
    assert.deepEqual(person.roles, ["client", "volunteer"]);
    assert.equal(person.householdMembers[0].name, "Dana's child");
    assert.equal(person.status, "active");
    assert.ok(
      await db.selectFrom("people").select("id").where("id", "=", person.id).executeTakeFirst(),
    );
    assert.ok(
      await db.selectFrom("people").select("id").where("id", "=", person.id).executeTakeFirst(),
    );
  });

  it("lets fundraising users create and manage donor profiles without exposing client records", async () => {
    await db
      .insertInto("people")
      .values(
        (({ householdMembers: _householdMembers, ...person }) => person)(
          personSchema.parse({
            id: "client-donor",
            firstName: "Casey",
            lastName: "Shared",
            roles: ["client", "donor"],
            incomeTotal: 950,
            referralSource: "agency",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }),
        ),
      )
      .execute();
    currentRole = "fundraiser";
    const createResponse = await app.inject({
      method: "POST",
      url: "/people",
      payload: { firstName: "Dana", lastName: "Donor", roles: ["donor"] },
    });
    assert.equal(createResponse.statusCode, 201, createResponse.body);
    const donor = createResponse.json<{ id: string; roles: string[] }>();
    assert.deepEqual(donor.roles, ["donor"]);

    const listResponse = await app.inject("/people");
    assert.equal(listResponse.statusCode, 200, listResponse.body);
    assert.deepEqual(
      listResponse
        .json()
        .items.map((person: { id: string }) => person.id)
        .toSorted(),
      [donor.id, "client-donor"].toSorted(),
    );
    assert.equal((await app.inject("/people/client-1")).statusCode, 404);
    assert.equal((await app.inject(`/people/${donor.id}`)).statusCode, 200);
    const sharedPersonResponse = await app.inject("/people/client-donor");
    assert.equal(sharedPersonResponse.statusCode, 200, sharedPersonResponse.body);
    assert.deepEqual(sharedPersonResponse.json().roles, ["donor"]);
    assert.equal(sharedPersonResponse.json().incomeTotal, 0);
    assert.equal(sharedPersonResponse.json().referralSource, null);
    assert.equal(
      (await app.inject({ method: "DELETE", url: "/people/client-donor" })).statusCode,
      403,
    );
    assert.equal(
      (
        await app.inject({
          method: "PATCH",
          url: `/people/${donor.id}`,
          payload: { facilityId: "facility-1" },
        })
      ).statusCode,
      403,
    );

    const removeDonorRoleResponse = await app.inject({
      method: "PATCH",
      url: "/people/client-donor",
      payload: { roles: ["client"] },
    });
    assert.equal(removeDonorRoleResponse.statusCode, 200, removeDonorRoleResponse.body);
    assert.deepEqual(removeDonorRoleResponse.json().roles, []);
    assert.equal((await app.inject("/people/client-donor")).statusCode, 404);
  });

  it("prevents removing a client role while visits exist", async () => {
    currentRole = "admin";
    await db
      .insertInto("visits")
      .values({
        id: "visit-for-client-1",
        occurredAt: new Date().toISOString(),
        performedByVolunteerId: null,
        status: "completed",
        legacyId: "visit-legacy-1",
        clientId: "client-1",
        administrations: [],
      })
      .execute();

    const response = await app.inject({
      method: "PATCH",
      url: "/people/client-1",
      payload: { roles: ["volunteer"], status: "active" },
    });

    assert.equal(response.statusCode, 409, response.body);
    assert.match(response.json().detail, /visits exist/);
  });

  it("prevents removing a volunteer role while time entries exist", async () => {
    currentRole = "admin";
    await db
      .insertInto("timeEntries")
      .values({
        id: "time-entry-for-volunteer",
        personId: "person-both",
        clockedInAt: new Date().toISOString(),
        clockedOutAt: null,
        autoClockOutAt: null,
        facilityId: "facility-1",
        loggedTime: 1,
      })
      .execute();

    const response = await app.inject({
      method: "PATCH",
      url: "/people/person-both",
      payload: { roles: ["client"] },
    });

    assert.equal(response.statusCode, 409, response.body);
    assert.match(response.json().detail, /time entries exist/);
  });

  it("requires operations access to remove a volunteer role", async () => {
    currentRole = "writer";
    const response = await app.inject({
      method: "PATCH",
      url: "/people/person-both",
      payload: { roles: ["client"] },
    });

    assert.equal(response.statusCode, 403, response.body);
  });

  it("allows removing a role when it has no related entries", async () => {
    currentRole = "admin";
    const addRoleResponse = await app.inject({
      method: "PATCH",
      url: "/people/client-2",
      payload: { roles: ["client", "volunteer"], status: "active" },
    });
    assert.equal(addRoleResponse.statusCode, 200, addRoleResponse.body);

    const response = await app.inject({
      method: "PATCH",
      url: "/people/client-2",
      payload: { roles: ["client"] },
    });

    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json().roles, ["client"]);
  });

  it("prevents removing a donor role while donations exist", async () => {
    currentRole = "admin";
    await db
      .insertInto("people")
      .values(
        (({ householdMembers: _householdMembers, ...person }) => person)(
          personSchema.parse({
            id: "donor-with-donation",
            firstName: "Taylor",
            lastName: "Donor",
            roles: ["donor"],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }),
        ),
      )
      .execute();
    await db
      .insertInto("donations")
      .values({
        id: "donation-for-role-check",
        personId: "donor-with-donation",
        date: "2026-12-01",
        amount: 25,
        type: "General",
      })
      .execute();

    const response = await app.inject({
      method: "PATCH",
      url: "/people/donor-with-donation",
      payload: { roles: ["client"] },
    });
    assert.equal(response.statusCode, 409, response.body);
    assert.match(response.json().detail, /donations exist/);
  });
});
