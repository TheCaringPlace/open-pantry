import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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
import { volunteerBadgeIssueResponseSchema } from "@thecaringplace/open-pantry-contracts";
import type { Persistence, PersistenceDatabase } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import type { PantryAuth } from "@thecaringplace/open-pantry-portal-api/auth/auth.js";
import { registerVolunteerBadgeRoutes } from "@thecaringplace/open-pantry-portal-api/people/badge-routes.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";

describe("volunteer badge API", () => {
  let pglite: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let app: PantryFastifyInstance;
  let settings: SettingsStore;
  let settingsDirectory: string;

  before(async () => {
    pglite = new PGlite();
    db = new Kysely<PersistenceDatabase>({ dialect: new PGliteDialect(pglite) });
    await sql`create table people (
      id text primary key,
      roles text[] not null,
      status text not null
    )`.execute(db);
    await sql`create table "volunteerBadges" (
      id text primary key,
      "personId" text not null,
      "tokenHash" text not null unique,
      "createdAt" text not null,
      "revokedAt" text
    )`.execute(db);
    await sql`insert into people (id, roles, status) values
      ('volunteer-1', array['volunteer'], 'active'),
      ('volunteer-inactive', array['volunteer'], 'inactive'),
      ('client-1', array['client'], 'active')`.execute(db);

    const fakeAuth = {
      api: {
        getSession: async () => ({
          user: {
            id: "admin-1",
            name: "Test Admin",
            email: "admin@example.test",
            emailVerified: true,
          },
        }),
      },
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const auth = fakeAuth as unknown as PantryAuth;
    const fakePool = {
      query: async () => ({
        rows: [{ role: "admin", colorMode: "system", emailVerified: true, status: "active" }],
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
    settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-volunteer-badge-test-"));
    settings = new SettingsStore(settingsDirectory);
    await settings.initialize();

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerVolunteerBadgeRoutes(app, auth, persistence, settings);
    await app.ready();
  });

  after(async () => {
    await app.close();
    settings.close();
    await db.destroy();
    await rm(settingsDirectory, { recursive: true, force: true });
  });

  it("issues a one-time token, stores only its hash, and replaces the previous badge", async () => {
    const initialStatus = await app.inject("/people/volunteer-1/badge");
    assert.equal(initialStatus.statusCode, 200);
    assert.deepEqual(initialStatus.json(), { active: false, createdAt: null });
    assert.equal(initialStatus.headers["cache-control"], "no-store");

    const firstIssue = await app.inject({ method: "POST", url: "/people/volunteer-1/badge" });
    assert.equal(firstIssue.statusCode, 201);
    const firstToken = volunteerBadgeIssueResponseSchema.parse(firstIssue.json()).token;
    assert.match(firstToken, /^\d{24}$/);
    assert.equal(firstIssue.headers["cache-control"], "no-store");
    const firstStored = await db
      .selectFrom("volunteerBadges")
      .selectAll()
      .where("revokedAt", "is", null)
      .executeTakeFirstOrThrow();
    assert.equal(firstStored.tokenHash, createHash("sha256").update(firstToken).digest("hex"));
    assert.notEqual(firstStored.tokenHash, firstToken);

    const secondIssue = await app.inject({ method: "POST", url: "/people/volunteer-1/badge" });
    assert.equal(secondIssue.statusCode, 201);
    const secondToken = volunteerBadgeIssueResponseSchema.parse(secondIssue.json()).token;
    assert.notEqual(secondToken, firstToken);
    const rows = await db
      .selectFrom("volunteerBadges")
      .select(["tokenHash", "revokedAt"])
      .execute();
    assert.equal(rows.length, 2);
    const firstBadge = rows.find(
      ({ tokenHash }) => tokenHash === createHash("sha256").update(firstToken).digest("hex"),
    );
    const secondBadge = rows.find(
      ({ tokenHash }) => tokenHash === createHash("sha256").update(secondToken).digest("hex"),
    );
    assert.ok(firstBadge);
    assert.ok(secondBadge);
    assert.notEqual(firstBadge.revokedAt, null);
    assert.equal(secondBadge.revokedAt, null);

    const activeStatus = await app.inject("/people/volunteer-1/badge");
    assert.equal(activeStatus.statusCode, 200);
    assert.equal(activeStatus.json().active, true);
  });

  it("does not issue badges to inactive volunteers or non-volunteers", async () => {
    const inactive = await app.inject({
      method: "POST",
      url: "/people/volunteer-inactive/badge",
    });
    const client = await app.inject({ method: "POST", url: "/people/client-1/badge" });
    assert.equal(inactive.statusCode, 404);
    assert.equal(client.statusCode, 404);
  });

  it("revokes active badges", async () => {
    const response = await app.inject({ method: "DELETE", url: "/people/volunteer-1/badge" });
    assert.equal(response.statusCode, 204);
    const status = await app.inject("/people/volunteer-1/badge");
    assert.deepEqual(status.json(), { active: false, createdAt: null });
  });
});
