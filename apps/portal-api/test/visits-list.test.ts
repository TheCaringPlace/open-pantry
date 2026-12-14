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
import Fastify, { type FastifyError } from "fastify";
import { Kysely } from "kysely";
import { PGliteDialect } from "kysely-pglite-dialect";
import { afterAll as after, beforeAll as before, describe, it } from "vitest";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { PantryAuth } from "@thecaringplace/open-pantry-portal-api/auth/auth.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import { registerVisitRoutes } from "@thecaringplace/open-pantry-portal-api/visits/routes.js";
import { connectTestPersistence } from "./support/persistence.js";

type ExplainPlanNode = {
  "Index Name"?: string;
  Plans?: ExplainPlanNode[];
};

function planIndexNames(plan: ExplainPlanNode): string[] {
  return [
    ...(plan["Index Name"] ? [plan["Index Name"]] : []),
    ...(plan.Plans ?? []).flatMap(planIndexNames),
  ];
}

describe("visit list API", () => {
  let database: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let persistence: Persistence;
  let app: PantryFastifyInstance;
  let settingsDirectory: string;
  let closePersistence: (() => Promise<void>) | undefined;

  async function deleteSortFixtures(visits: { id: string }[], people: { id: string }[]) {
    const visitIds = visits.map(({ id }) => id);
    const peopleIds = people.map(({ id }) => id);
    await db.deleteFrom("visits").where("id", "in", visitIds).execute();
    await db.deleteFrom("people").where("id", "in", peopleIds).execute();
  }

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
    app.setErrorHandler((error: FastifyError, _request, reply) =>
      sendProblem(reply, error.statusCode ?? 500, "The request could not be processed."),
    );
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

  it("rejects numeric sorting for the indexed visit sort fields", async () => {
    const response = await app.inject("/visits?sortBy=occurredAt&sortType=number");

    assert.equal(response.statusCode, 400, response.body);
  });

  it("rejects unsupported visit sort fields", async () => {
    const response = await app.inject("/visits?sortBy=customFields.rank");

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

  it("sorts by createdAt through the indexed cursor path", async () => {
    const firstPage = await app.inject("/visits?sortBy=createdAt&sortDirection=desc");

    assert.equal(firstPage.statusCode, 200, firstPage.body);
    const firstResult = firstPage.json();
    assert.equal(firstResult.items[0].id, "visit-100");
    assert.equal(firstResult.items.at(-1).id, "visit-051");
    assert.equal(typeof firstResult.cursor, "string");

    const secondPage = await app.inject(
      `/visits?sortBy=createdAt&sortDirection=desc&cursor=${encodeURIComponent(firstResult.cursor)}`,
    );

    assert.equal(secondPage.statusCode, 200, secondPage.body);
    assert.equal(secondPage.json().items[0].id, "visit-050");
    assert.equal(secondPage.json().items.at(-1).id, "visit-001");
  });

  it("sorts by indexed fields and includes runners without a volunteer role", async () => {
    const now = new Date().toISOString();
    const { householdMembers: _householdMembers, ...runner } = personSchema.parse({
      id: "sort-runner-other-role",
      roles: ["donor"],
      firstName: "Sort",
      lastName: "Runner",
      createdAt: now,
      updatedAt: now,
    });
    const people = [runner];
    await db.insertInto("people").values(people).execute();

    const visits = [
      ["sort-visit-cancelled", "cancelled", null],
      ["sort-visit-completed", "completed", runner.id],
    ].map(([id, status, runnerId]) =>
      visitSchema.parse({
        id,
        occurredAt: now,
        performedByVolunteerId: runnerId,
        status,
        legacyId: "IndexSort",
        clientId: "client-1",
        administrations: [],
        createdAt: now,
        updatedAt: now,
      }),
    );
    await db.insertInto("visits").values(visits).execute();

    try {
      const firstPage = await app.inject(
        "/visits?search=IndexSort&sortBy=status&sortDirection=asc&pageSize=1",
      );
      assert.equal(firstPage.statusCode, 200, firstPage.body);
      assert.equal(firstPage.json().items[0].id, "sort-visit-cancelled");
      const secondPage = await app.inject(
        `/visits?search=IndexSort&sortBy=status&sortDirection=asc&pageSize=1&cursor=${encodeURIComponent(firstPage.json().cursor)}`,
      );
      assert.equal(secondPage.statusCode, 200, secondPage.body);
      assert.equal(secondPage.json().items[0].id, "sort-visit-completed");
      assert.equal(secondPage.json().items[0].performedByName, "Sort Runner");

      const fullPage = await app.inject(
        "/visits?search=IndexSort&sortBy=status&sortDirection=asc&pageSize=2",
      );
      assert.equal(fullPage.statusCode, 200, fullPage.body);
      assert.deepEqual(
        fullPage.json().items.map((visit: { id: string }) => visit.id),
        ["sort-visit-cancelled", "sort-visit-completed"],
      );
    } finally {
      await deleteSortFixtures(visits, people);
    }
  });

  it("sorts visit relationship columns by displayed name across pages", async () => {
    const now = new Date().toISOString();
    const people = [
      ["sort-client-alpha", "client", "SortClient", "Alpha"],
      ["sort-client-zulu", "client", "SortClient", "Zulu"],
      ["sort-runner-alpha", "volunteer", "SortRunner", "Alpha"],
      ["sort-runner-zulu", "volunteer", "SortRunner", "Zulu"],
    ].map(([id, role, firstName, lastName]) => {
      const { householdMembers: _householdMembers, ...person } = personSchema.parse({
        id,
        roles: [role],
        firstName,
        lastName,
        createdAt: now,
        updatedAt: now,
      });
      return person;
    });
    const visits = [
      ["sort-visit-alpha-client", "sort-client-alpha", "sort-runner-zulu"],
      ["sort-visit-zulu-client", "sort-client-zulu", "sort-runner-alpha"],
    ].map(([id, clientId, performedByVolunteerId]) =>
      visitSchema.parse({
        id,
        clientId,
        performedByVolunteerId,
        occurredAt: now,
        status: "completed",
        legacyId: "",
        administrations: [],
        createdAt: now,
        updatedAt: now,
      }),
    );
    await db.insertInto("people").values(people).execute();
    await db.insertInto("visits").values(visits).execute();

    try {
      for (const [sortBy, queryParams, expectedNames] of [
        ["clientName", { search: "SortClient" }, ["SortClient Zulu", "SortClient Alpha"]],
        ["performedByName", {}, ["SortRunner Zulu", "SortRunner Alpha"]],
      ] as const) {
        const query = new URLSearchParams({
          ...queryParams,
          sortBy,
          sortDirection: "desc",
          pageSize: "1",
        });
        for (const expectedName of expectedNames) {
          const response = await app.inject(`/visits?${query}`);
          assert.equal(response.statusCode, 200, response.body);
          const { items, cursor } = response.json();
          assert.equal(items[0][sortBy], expectedName);
          if (cursor) {
            query.set("cursor", cursor);
          }
        }
      }
    } finally {
      await deleteSortFixtures(visits, people);
    }
  });

  it("loads only the requested visit rows", async () => {
    const visits = await persistence.visitRepository.loadRows(["visit-000"]);

    assert.deepEqual(
      visits.map(({ id }) => id),
      ["visit-000"],
    );
  });

  it("uses PostgreSQL indexes for every supported visit sort", async () => {
    await database.exec(`
      insert into visits (id, "occurredAt", status, "legacyId", "clientId", administrations)
      select
        'index-plan-' || visit_number::text,
        '2026-01-01T00:00:00Z'::timestamptz + visit_number * interval '1 second',
        case when visit_number % 2 = 0 then 'completed' else 'cancelled' end,
        '',
        'client-1',
        '[]'::jsonb
      from generate_series(1, 10000) as visit_number;
      analyze visits;
      analyze people;
    `);

    try {
      const expectedIndexes = [
        { sortBy: "occurredAt", sortDirection: "desc", index: "visits_occurredat_id_idx" },
        {
          sortBy: "occurredAt",
          sortDirection: "asc",
          index: "visits_occurredat_asc_id_idx",
        },
        { sortBy: "createdAt", sortDirection: "desc", index: "visits_createdat_id_idx" },
        {
          sortBy: "createdAt",
          sortDirection: "asc",
          index: "visits_createdat_asc_id_idx",
        },
        { sortBy: "status", sortDirection: "asc", index: "visits_status_id_idx" },
        { sortBy: "status", sortDirection: "desc", index: "visits_status_desc_id_idx" },
      ] as const;

      for (const { sortBy, sortDirection, index } of expectedIndexes) {
        const query = persistence.visitRepository
          .listIdsQuery({ pageSize: 50, sortBy, sortDirection, sortType: "text" })
          .compile();
        const result = await database.query<{ "QUERY PLAN": { Plan: ExplainPlanNode }[] }>(
          `explain (format json) ${query.sql}`,
          query.parameters.map(String),
        );
        const plan = result.rows[0]?.["QUERY PLAN"]?.[0]?.Plan;

        assert.ok(plan, `PostgreSQL returned no plan for ${sortBy} ${sortDirection}.`);
        assert.ok(
          planIndexNames(plan).includes(index),
          `Expected ${index} for ${sortBy} ${sortDirection}; got ${JSON.stringify(plan)}.`,
        );
      }
    } finally {
      await database.exec("delete from visits where id like 'index-plan-%'");
    }
  });
});
