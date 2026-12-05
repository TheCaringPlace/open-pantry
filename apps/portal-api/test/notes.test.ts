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
import { applicationSchemaSql } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "@thecaringplace/open-pantry-portal-api/auth/auth.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import { registerNoteRoutes } from "@thecaringplace/open-pantry-portal-api/notes/routes.js";

describe("notes API", () => {
  let database: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let app: PantryFastifyInstance;
  let settingsDirectory: string;
  let actorId = "reader-1";
  let actorRole = "reader";

  beforeAll(async () => {
    database = new PGlite();
    db = new Kysely<PersistenceDatabase>({ dialect: new PGliteDialect(database) });
    await database.exec(applicationSchemaSql);
    await db
      .insertInto("people")
      .values({ id: "person-1", roles: ["client"] })
      .execute();
    await db
      .insertInto("people")
      .values({ id: "person-2", roles: ["volunteer"] })
      .execute();
    await db
      .insertInto("campaigns")
      .values({
        id: "campaign-1",
        name: "Campaign 1",
        startDate: "2026-12-01",
        endDate: "2026-12-31",
        target: 100,
      })
      .execute();
    await db
      .insertInto("donations")
      .values({
        id: "donation-1",
        personId: "person-1",
        campaignId: "campaign-1",
        date: "2026-12-01",
        amount: 25,
        type: "cash",
      })
      .execute();
    await db
      .insertInto("visits")
      .values({
        id: "visit-1",
        occurredAt: "2026-12-01T10:00:00.000Z",
        performedByVolunteerId: null,
        status: "completed",
        legacyId: "",
        clientId: "person-1",
        administrations: [],
      })
      .execute();

    const fakeAuth = {
      api: {
        getSession: async () => ({
          user: { id: actorId, name: actorId, email: `${actorId}@example.test` },
        }),
      },
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const auth = fakeAuth as unknown as PantryAuth;
    const fakePool = {
      query: async () => ({
        rows: [
          {
            role: actorRole,
            colorMode: "system",
            emailVerified: true,
            status: "active",
          },
        ],
      }),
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
    settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-notes-test-"));
    const settings = new SettingsStore(settingsDirectory);
    await settings.initialize();
    await settings.writeRoleAccess({
      roles: [
        { id: "reader", label: "Reader", permissions: ["readContent"] },
        { id: "operations", label: "Operations", permissions: ["manageOperations"] },
        { id: "fundraiser", label: "Fundraiser", permissions: ["manageFundraising"] },
        { id: "no_access", label: "No access", permissions: [] },
      ],
    });

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerNoteRoutes(app, auth, persistence, settings);
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    await db?.destroy();
    if (settingsDirectory) {
      await rm(settingsDirectory, { recursive: true, force: true });
    }
  });

  it("lets entity readers add notes and returns the newest notes first", async () => {
    actorId = "reader-1";
    actorRole = "reader";
    const older = await app.inject({
      method: "POST",
      url: "/people/person-1/notes",
      payload: { note: "Older note" },
    });
    const newer = await app.inject({
      method: "POST",
      url: "/people/person-1/notes",
      payload: { note: "Newer note" },
    });
    const visitNote = await app.inject({
      method: "POST",
      url: "/visits/visit-1/notes",
      payload: { note: "Visit note" },
    });

    assert.equal(older.statusCode, 201, older.body);
    assert.equal(newer.statusCode, 201, newer.body);
    assert.equal(visitNote.statusCode, 201, visitNote.body);
    assert.equal(older.json().canModify, true);
    assert.equal(visitNote.json().entityType, "visit");
    await db
      .updateTable("notes")
      .set({ createdAt: "2026-01-01T00:00:00.000Z" })
      .where("id", "=", older.json().id)
      .execute();

    const list = await app.inject("/people/person-1/notes");
    assert.equal(list.statusCode, 200, list.body);
    assert.deepEqual(
      list.json().map((note: { note: string }) => note.note),
      ["Newer note", "Older note"],
    );
  });

  it("limits editing and deletion to the author or an administrator", async () => {
    actorId = "reader-2";
    actorRole = "reader";
    const noteId = (
      await db
        .selectFrom("notes")
        .select("id")
        .where("personId", "=", "person-1")
        .executeTakeFirstOrThrow()
    ).id;
    assert.equal(
      (
        await app.inject({
          method: "PATCH",
          url: `/notes/${noteId}`,
          payload: { note: "Intrusion" },
        })
      ).statusCode,
      403,
    );
    assert.equal((await app.inject({ method: "DELETE", url: `/notes/${noteId}` })).statusCode, 403);

    actorId = "reader-1";
    const updated = await app.inject({
      method: "PATCH",
      url: `/notes/${noteId}`,
      payload: { note: "Edited by author" },
    });
    assert.equal(updated.statusCode, 200, updated.body);
    assert.equal(updated.json().note, "Edited by author");

    actorId = "administrator";
    actorRole = "admin";
    const adminUpdate = await app.inject({
      method: "PATCH",
      url: `/notes/${noteId}`,
      payload: { note: "Edited by admin" },
    });
    assert.equal(adminUpdate.statusCode, 200, adminUpdate.body);
    assert.equal(adminUpdate.json().canModify, true);
    assert.equal((await app.inject({ method: "DELETE", url: `/notes/${noteId}` })).statusCode, 204);
  });

  it("requires read access to add or view notes", async () => {
    actorRole = "no_access";
    assert.equal(
      (await app.inject({ method: "POST", url: "/people/person-1/notes", payload: { note: "No" } }))
        .statusCode,
      403,
    );
    assert.equal((await app.inject("/visits/visit-1/notes")).statusCode, 403);
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/campaigns/campaign-1/notes",
          payload: { note: "No" },
        })
      ).statusCode,
      403,
    );
    assert.equal((await app.inject("/donations/donation-1/notes")).statusCode, 403);
  });

  it("checks that the reader can access the linked person", async () => {
    actorRole = "reader";
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/people/person-2/notes",
          payload: { note: "Not visible to a content reader" },
        })
      ).statusCode,
      404,
    );

    actorRole = "operations";
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/people/person-2/notes",
          payload: { note: "Visible to operations" },
        })
      ).statusCode,
      201,
    );
  });

  it("lets fundraising users add and view notes on campaigns and donations", async () => {
    actorId = "fundraiser-1";
    actorRole = "fundraiser";
    const campaignNote = await app.inject({
      method: "POST",
      url: "/campaigns/campaign-1/notes",
      payload: { note: "Campaign note" },
    });
    const donationNote = await app.inject({
      method: "POST",
      url: "/donations/donation-1/notes",
      payload: { note: "Donation note" },
    });
    assert.equal(campaignNote.statusCode, 201, campaignNote.body);
    assert.equal(campaignNote.json().entityType, "campaign");
    assert.equal(donationNote.statusCode, 201, donationNote.body);
    assert.equal(donationNote.json().entityType, "donation");
    assert.equal((await app.inject("/campaigns/campaign-1/notes")).statusCode, 200);
    assert.equal((await app.inject("/donations/donation-1/notes")).statusCode, 200);
  });
});
