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
import { userDetailResponseSchema } from "@thecaringplace/open-pantry-contracts";
import type { Persistence, PersistenceDatabase } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "@thecaringplace/open-pantry-portal-api/auth/auth.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import { registerUserRoutes } from "@thecaringplace/open-pantry-portal-api/users/routes.js";

describe("user ban routes", () => {
  let pglite: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let app: PantryFastifyInstance;
  let settings: SettingsStore;
  let settingsDirectory: string;

  beforeAll(async () => {
    pglite = new PGlite();
    db = new Kysely<PersistenceDatabase>({ dialect: new PGliteDialect(pglite) });
    await db.schema
      .createTable("user")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("name", "text", (column) => column.notNull())
      .addColumn("email", "text", (column) => column.notNull())
      .addColumn("emailVerified", "boolean", (column) => column.notNull().defaultTo(false))
      .addColumn("banned", "boolean", (column) => column.notNull().defaultTo(false))
      .addColumn("banReason", "text")
      .addColumn("banExpires", "text")
      .addColumn("role", "text")
      .addColumn("status", "text")
      .addColumn("colorMode", "text", (column) => column.notNull().defaultTo("system"))
      .addColumn("customFields", "jsonb", (column) => column.notNull().defaultTo("{}"))
      .addColumn("createdBy", "text")
      .addColumn("createdAt", "text", (column) => column.notNull())
      .addColumn("updatedBy", "text")
      .addColumn("updatedAt", "text", (column) => column.notNull())
      .execute();
    await db.schema
      .createTable("session")
      .addColumn("id", "text", (column) => column.primaryKey())
      .addColumn("userId", "text", (column) => column.notNull())
      .execute();

    const now = new Date().toISOString();
    await db
      .insertInto("user")
      .values([
        {
          id: "manager-1",
          name: "User Manager",
          email: "manager@example.test",
          emailVerified: true,
          role: "user_manager",
          status: "active",
          colorMode: "system",
          customFields: {},
          createdBy: null,
          createdAt: now,
          updatedBy: null,
          updatedAt: now,
        },
        {
          id: "target-1",
          name: "Target User",
          email: "target@example.test",
          emailVerified: false,
          role: "user",
          status: "active",
          colorMode: "system",
          customFields: {},
          createdBy: "manager-1",
          createdAt: now,
          updatedBy: "manager-1",
          updatedAt: now,
        },
      ])
      .execute();
    await pglite.query('INSERT INTO "session" (id, "userId") VALUES ($1, $2)', [
      "target-session",
      "target-1",
    ]);

    const fakeAuth = {
      api: {
        getSession: async () => ({
          user: {
            id: "manager-1",
            name: "User Manager",
            email: "manager@example.test",
            emailVerified: true,
          },
        }),
      },
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const auth = fakeAuth as unknown as PantryAuth;
    const fakePool = {
      query: (query: string, parameters?: unknown[]) => pglite.query(query, parameters),
      connect: async () => ({
        query: (query: string, parameters?: unknown[]) => {
          if (["BEGIN", "COMMIT", "ROLLBACK"].includes(query)) {
            return Promise.resolve({ rows: [], rowCount: 0 });
          }
          return pglite.query(query, parameters);
        },
        release: () => undefined,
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

    settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-user-ban-test-"));
    settings = new SettingsStore(settingsDirectory);
    await settings.initialize();
    await settings.writeRoleAccess({
      roles: [{ id: "user_manager", label: "User manager", permissions: ["manageUsers"] }],
    });

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerUserRoutes(app, auth, persistence, settings);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await db.destroy();
    await rm(settingsDirectory, { recursive: true, force: true });
  });

  it("returns and updates the signed-in user's full profile at /me/profile", async () => {
    const profile = await app.inject("/me/profile");
    assert.equal(profile.statusCode, 200, profile.body);
    const currentUser = userDetailResponseSchema.parse(profile.json());
    assert.equal(currentUser.user.id, "manager-1");
    assert.equal(currentUser.user.email, "manager@example.test");

    const updated = await app.inject({
      method: "PUT",
      url: "/me/profile",
      payload: { name: "Updated Manager", email: "updated-manager@example.test" },
    });
    assert.equal(updated.statusCode, 200, updated.body);
    const updatedUser = userDetailResponseSchema.parse(updated.json());
    assert.equal(updatedUser.user.name, "Updated Manager");
    assert.equal(updatedUser.user.email, "updated-manager@example.test");
    assert.equal(updatedUser.user.emailVerified, false);

    const roleChange = await app.inject({
      method: "PUT",
      url: "/me/profile",
      payload: { role: "viewer" },
    });
    assert.equal(roleChange.statusCode, 403);
  });

  it("requires user-management access, bans other users and revokes sessions, and unbans them", async () => {
    const denyUserManager = await db
      .updateTable("user")
      .set({ role: "viewer" })
      .where("id", "=", "manager-1")
      .execute();
    assert.equal(denyUserManager.length, 1);
    const forbidden = await app.inject({
      method: "POST",
      url: "/users/target-1/ban",
      payload: { banExpires: null, banReason: null },
    });
    assert.equal(forbidden.statusCode, 403);

    await db
      .updateTable("user")
      .set({ role: "user_manager" })
      .where("id", "=", "manager-1")
      .execute();
    const selfBan = await app.inject({
      method: "POST",
      url: "/users/manager-1/ban",
      payload: { banExpires: null, banReason: null },
    });
    assert.equal(selfBan.statusCode, 400);

    const pastExpiry = await app.inject({
      method: "POST",
      url: "/users/target-1/ban",
      payload: {
        banExpires: new Date(Date.now() - 60_000).toISOString(),
        banReason: "Expired already",
      },
    });
    assert.equal(pastExpiry.statusCode, 400);

    const expiry = new Date(Date.now() + 60_000).toISOString();
    const banned = await app.inject({
      method: "POST",
      url: "/users/target-1/ban",
      payload: { banExpires: expiry, banReason: "Policy review" },
    });
    assert.equal(banned.statusCode, 200, banned.body);
    const bannedUser = userDetailResponseSchema.parse(banned.json()).user;
    assert.equal(bannedUser.banned, true);
    assert.equal(bannedUser.banReason, "Policy review");
    assert.equal(new Date(bannedUser.banExpires ?? "").toISOString(), expiry);
    assert.deepEqual((await pglite.query('SELECT id FROM "session"')).rows, []);

    const unbanned = await app.inject({ method: "DELETE", url: "/users/target-1/ban" });
    assert.equal(unbanned.statusCode, 200, unbanned.body);
    const unbannedUser = userDetailResponseSchema.parse(unbanned.json()).user;
    assert.equal(unbannedUser.banned, false);
    assert.equal(unbannedUser.banReason, null);
    assert.equal(unbannedUser.banExpires, null);
  });
});
