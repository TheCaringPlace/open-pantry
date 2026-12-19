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
import type { PersistenceDatabase } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import { registerVolunteerBadgeRoutes } from "@thecaringplace/open-pantry-portal-api/people/badge-routes.js";
import { registerClientBadgeRoutes } from "@thecaringplace/open-pantry-portal-api/people/client-badge-routes.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import { connectTestPersistence } from "./support/persistence.js";

describe("badge API", () => {
  let pglite: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let app: PantryFastifyInstance;
  let settings: SettingsStore;
  let settingsDirectory: string;
  let closePersistence: (() => Promise<void>) | undefined;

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
      "tokenCiphertext" text not null,
      "createdAt" text not null,
      "revokedAt" text
    )`.execute(db);
    await sql`create table "clientBadges" (like "volunteerBadges" including all)`.execute(db);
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
    const connected = await connectTestPersistence(pglite);
    const { persistence } = connected;
    closePersistence = connected.close;
    settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-volunteer-badge-test-"));
    settings = new SettingsStore(settingsDirectory);
    await settings.initialize();

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    const encryptionKey = "ab".repeat(32);
    registerVolunteerBadgeRoutes(app, auth, persistence, settings, encryptionKey);
    registerClientBadgeRoutes(app, auth, persistence, settings, encryptionKey);
    await app.ready();
  });

  after(async () => {
    await app.close();
    settings.close();
    await closePersistence?.();
    await db.destroy();
    await rm(settingsDirectory, { recursive: true, force: true });
  });

  it.each([
    { path: "/people/volunteer-1/badges/volunteer", table: "volunteerBadges" },
    { path: "/people/client-1/badges/client", table: "clientBadges" },
  ] as const)(
    "reprints, replaces, and revokes an encrypted badge at $path",
    async ({ path, table }) => {
      const printPath = `${path}/print`;
      const initialStatus = await app.inject(path);
      assert.equal(initialStatus.statusCode, 200);
      assert.deepEqual(initialStatus.json(), { active: false, createdAt: null });
      assert.equal(initialStatus.headers["cache-control"], "no-store");
      assert.equal((await app.inject(printPath)).statusCode, 404);

      const firstIssue = await app.inject({ method: "POST", url: path });
      assert.equal(firstIssue.statusCode, 201);
      const firstBadge = volunteerBadgeIssueResponseSchema.parse(firstIssue.json());
      const firstToken = firstBadge.token;
      assert.match(firstToken, /^\d{24}$/);
      assert.equal(firstIssue.headers["cache-control"], "no-store");
      const firstStored = await db
        .selectFrom(table)
        .selectAll()
        .where("revokedAt", "is", null)
        .executeTakeFirstOrThrow();
      assert.equal(firstStored.tokenHash, createHash("sha256").update(firstToken).digest("hex"));
      assert.ok(!JSON.stringify(firstStored).includes(firstToken));

      const activeStatus = await app.inject(path);
      assert.deepEqual(activeStatus.json(), { active: true, createdAt: firstBadge.createdAt });
      const denied = await app.inject({ url: printPath, headers: { authorization: "invalid" } });
      assert.equal(denied.statusCode, 401);
      const printed = await app.inject(printPath);
      assert.equal(printed.statusCode, 200);
      assert.equal(printed.headers["cache-control"], "no-store");
      assert.deepEqual(printed.json(), firstBadge);
      assert.deepEqual(await db.selectFrom(table).selectAll().execute(), [firstStored]);

      const secondIssue = await app.inject({ method: "POST", url: path });
      assert.equal(secondIssue.statusCode, 201);
      const secondToken = volunteerBadgeIssueResponseSchema.parse(secondIssue.json()).token;
      assert.notEqual(secondToken, firstToken);
      const rows = await db.selectFrom(table).select(["tokenHash", "revokedAt"]).execute();
      assert.equal(rows.length, 2);
      const oldBadge = rows.find(({ tokenHash }) => tokenHash === firstStored.tokenHash);
      const newBadge = rows.find(
        ({ tokenHash }) => tokenHash === createHash("sha256").update(secondToken).digest("hex"),
      );
      assert.ok(oldBadge?.revokedAt);
      assert.equal(newBadge?.revokedAt, null);

      assert.deepEqual((await app.inject(printPath)).json(), secondIssue.json());
      assert.equal((await app.inject({ method: "DELETE", url: path })).statusCode, 204);
      assert.equal((await app.inject(printPath)).statusCode, 404);
      assert.deepEqual((await app.inject(path)).json(), { active: false, createdAt: null });
    },
  );

  it("does not issue badges to inactive volunteers or non-volunteers", async () => {
    const inactive = await app.inject({
      method: "POST",
      url: "/people/volunteer-inactive/badges/volunteer",
    });
    const client = await app.inject({ method: "POST", url: "/people/client-1/badges/volunteer" });
    assert.equal(inactive.statusCode, 404);
    assert.equal(client.statusCode, 404);
  });
});
