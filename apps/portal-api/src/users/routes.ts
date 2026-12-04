import { randomBytes } from "node:crypto";
import {
  DEFAULT_PAGE_SIZE,
  paginationQuerySchema,
  problemDetailsSchema,
  userCreateSchema,
  userDeleteRequestSchema,
  userDeleteResponseSchema,
  userDetailResponseSchema,
  userListResponseSchema,
  userNamesResponseSchema,
  userBanRequestSchema,
  userSchema,
  userUpdateSchema,
  type User,
  type UserCreateInput,
  type UserUpdateInput,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import { z } from "zod";
import type { PantryAuth } from "../auth/auth.js";
import { accessPreHandler, authenticatedPreHandler } from "../auth/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import {
  advancedFilterCondition,
  searchPattern,
} from "@thecaringplace/open-pantry-api-common/http/pagination.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import { createUser } from "./service.js";
import type { SettingsStore } from "../settings/settings-store.js";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";

const USER_FILTER_FIELDS = new Set(Object.keys(userSchema.shape));
const idParams = z.object({ id: z.string().min(1) }).strict();
const namesQuerySchema = z.object({
  ids: z.union([z.string().min(1), z.array(z.string().min(1))]),
});

function profileForCreate(input: UserCreateInput, id: string, actorId: string): User {
  const now = new Date().toISOString();
  return userSchema.parse({
    ...input,
    id,
    createdBy: actorId,
    createdAt: now,
    updatedBy: actorId,
    updatedAt: now,
  });
}

function profilePatch(input: UserUpdateInput, actorId: string): Partial<User> {
  const parsed = userUpdateSchema.parse({
    ...input,
  });
  return Object.fromEntries(
    Object.entries({ ...parsed, updatedBy: actorId, updatedAt: new Date().toISOString() }).filter(
      ([, value]) => value !== undefined,
    ),
  ) as Partial<User>;
}

export function registerUserRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const { db, pool } = persistence;
  const authorizeUsers = accessPreHandler(auth, pool, settings, "manageUsers");
  const authorizeAuthenticated = authenticatedPreHandler(auth, pool, settings);
  const authorizeNames = accessPreHandler(auth, pool, settings, [
    "readContent",
    "writeContent",
    "manageUsers",
  ]);

  app.get(
    "/me/profile",
    {
      schema: {
        tags: ["users", "identity"],
        response: {
          200: userDetailResponseSchema,
          401: problemDetailsSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authorizeAuthenticated,
    },
    async (request, reply) => {
      const context = request.pantryAuthContext!;
      const user = await db
        .selectFrom("user")
        .selectAll()
        .where("id", "=", context.user.id)
        .executeTakeFirst();
      return user
        ? { user: userSchema.parse(user) }
        : sendProblem(reply, 404, "The user was not found.");
    },
  );

  app.put(
    "/me/profile",
    {
      schema: {
        tags: ["users", "identity"],
        body: userUpdateSchema,
        response: {
          200: userDetailResponseSchema,
          400: problemDetailsSchema,
          401: problemDetailsSchema,
          403: problemDetailsSchema,
          404: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
      preHandler: authorizeAuthenticated,
    },
    async (request, reply) => {
      const context = request.pantryAuthContext!;
      const actorId = context.user.id;
      const existing = await db
        .selectFrom("user")
        .selectAll()
        .where("id", "=", actorId)
        .executeTakeFirst();
      if (!existing) {
        return sendProblem(reply, 404, "The user was not found.");
      }

      const current = userSchema.parse(existing);
      const input = request.body;
      if (input.role !== undefined && input.role !== current.role) {
        return sendProblem(reply, 403, "You cannot change your own access role.");
      }
      if (input.role !== undefined) {
        const roleConfiguration = await settings.readRoleAccess();
        if (
          input.role !== "admin" &&
          !roleConfiguration.roles.some((role) => role.id === input.role)
        ) {
          return sendProblem(reply, 400, "Choose a configured role.");
        }
      }
      if (input.email && input.email.toLowerCase() !== (current.email ?? "").toLowerCase()) {
        const duplicate = await db
          .selectFrom("user")
          .select("id")
          .where("email", "ilike", input.email)
          .where("id", "<>", actorId)
          .executeTakeFirst();
        if (duplicate) {
          return sendProblem(reply, 409, "A user with that email already exists.");
        }
      }

      const patch = profilePatch(input, actorId);
      if (input.email && input.email.toLowerCase() !== (current.email ?? "").toLowerCase()) {
        patch.emailVerified = false;
      }
      const updated = await db
        .updateTable("user")
        .set(patch)
        .where("id", "=", actorId)
        .returningAll()
        .executeTakeFirstOrThrow();
      return { user: userSchema.parse(updated) };
    },
  );

  app.get(
    "/users",
    {
      schema: {
        tags: ["users"],
        querystring: paginationQuerySchema,
        response: { 200: userListResponseSchema },
      },
      preHandler: authorizeUsers,
    },
    async (request) => {
      const { cursor, search } = request.query;
      const pageSize = request.query.pageSize ?? DEFAULT_PAGE_SIZE;
      let query = db
        .selectFrom("user")
        .selectAll()
        .orderBy("id")
        .limit(pageSize + 1);
      if (cursor) {
        query = query.where("id", ">", cursor);
      }
      if (search) {
        const pattern = searchPattern(search);
        query = query.where((eb) =>
          eb.or([eb("email", "ilike", pattern), eb("name", "ilike", pattern)]),
        );
      }
      for (const filter of request.query.filters ?? []) {
        query = query.where(advancedFilterCondition("user", filter, USER_FILTER_FIELDS));
      }
      const rows = await query.execute();
      const items = rows.slice(0, pageSize).map((row) => userSchema.parse(row));
      return {
        items,
        ...(rows.length > pageSize && items.length ? { cursor: items.at(-1)!.id } : {}),
      };
    },
  );

  app.get(
    "/users/names",
    {
      schema: {
        tags: ["users"],
        querystring: namesQuerySchema,
        response: { 200: userNamesResponseSchema },
      },
      preHandler: authorizeNames,
    },
    async (request) => {
      const ids = Array.isArray(request.query.ids) ? request.query.ids : [request.query.ids];
      const rows = await db
        .selectFrom("user")
        .select(["id", "name"])
        .where("id", "in", ids.slice(0, 100))
        .execute();
      return {
        users: rows.map((user) => ({
          id: user.id,
          name: user.name,
        })),
      };
    },
  );

  app.post(
    "/users",
    {
      schema: {
        tags: ["users"],
        body: userCreateSchema,
        response: {
          201: userDetailResponseSchema,
          409: problemDetailsSchema,
          503: problemDetailsSchema,
        },
      },
      preHandler: authorizeUsers,
    },
    async (request, reply) => {
      const input = request.body;
      const roleConfiguration = await settings.readRoleAccess();
      if (
        input.role !== "admin" &&
        !roleConfiguration.roles.some((role) => role.id === input.role)
      ) {
        return sendProblem(reply, 400, "Choose a configured role.");
      }
      const duplicate = await db
        .selectFrom("user")
        .select("id")
        .where("email", "ilike", input.email)
        .executeTakeFirst();
      if (duplicate) {
        return sendProblem(reply, 409, "A user with that email already exists.");
      }
      if (!config.smtp.host || !config.smtp.fromEmail) {
        return sendProblem(
          reply,
          503,
          "Email delivery is not configured. Configure SMTP before creating users.",
        );
      }

      const actorId = request.pantryAuthContext!.user.id;
      const { user } = await createUser(auth, {
        email: input.email,
        // The user chooses their own password through the emailed one-time setup link.
        password: randomBytes(32).toString("base64url"),
        name: input.name,
      });
      const profile = profileForCreate(input, user.id, actorId);
      const created = await db
        .updateTable("user")
        .set(profile)
        .where("id", "=", user.id)
        .returningAll()
        .executeTakeFirstOrThrow();
      try {
        await auth.api.requestPasswordReset({
          body: {
            email: input.email,
            redirectTo: new URL("/portal/set-password", config.publicAppUrl).toString(),
          },
        });
      } catch (reason) {
        request.log.error({ err: reason, userId: user.id }, "User created but setup email failed");
        return sendProblem(
          reply,
          503,
          "The user was created, but the password setup email could not be sent. Resolve email delivery, then ask them to use Forgot your password on the sign-in page.",
        );
      }
      return reply.code(201).send({ user: userSchema.parse(created) });
    },
  );

  app.get(
    "/users/:id",
    {
      schema: {
        tags: ["users"],
        params: idParams,
        response: { 200: userDetailResponseSchema, 404: problemDetailsSchema },
      },
      preHandler: authorizeAuthenticated,
    },
    async (request, reply) => {
      const actor = request.pantryAuthContext!;
      if (request.params.id !== actor.user.id && !actor.access.includes("manageUsers")) {
        return sendProblem(reply, 403, "User management access is required.");
      }
      const user = await db
        .selectFrom("user")
        .selectAll()
        .where("id", "=", request.params.id)
        .executeTakeFirst();
      return user
        ? { user: userSchema.parse(user) }
        : sendProblem(reply, 404, "The user was not found.");
    },
  );

  app.patch(
    "/users/:id",
    {
      schema: {
        tags: ["users"],
        params: idParams,
        body: userUpdateSchema,
        response: {
          200: userDetailResponseSchema,
          403: problemDetailsSchema,
          404: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
      preHandler: authorizeAuthenticated,
    },
    async (request, reply) => {
      const { id } = request.params;
      const existing = await db
        .selectFrom("user")
        .selectAll()
        .where("id", "=", id)
        .executeTakeFirst();
      if (!existing) {
        return sendProblem(reply, 404, "The user was not found.");
      }
      const input = request.body;
      const actorId = request.pantryAuthContext!.user.id;
      const current = userSchema.parse(existing);
      if (id !== actorId && !request.pantryAuthContext!.access.includes("manageUsers")) {
        return sendProblem(reply, 403, "User management access is required.");
      }
      if (id === actorId && input.role !== undefined && input.role !== current.role) {
        return sendProblem(reply, 403, "You cannot change your own access role.");
      }
      if (input.role !== undefined) {
        const roleConfiguration = await settings.readRoleAccess();
        if (
          input.role !== "admin" &&
          !roleConfiguration.roles.some((role) => role.id === input.role)
        ) {
          return sendProblem(reply, 400, "Choose a configured role.");
        }
      }
      if (input.email && input.email.toLowerCase() !== (current.email ?? "").toLowerCase()) {
        const duplicate = await db
          .selectFrom("user")
          .select("id")
          .where("email", "ilike", input.email)
          .where("id", "<>", id)
          .executeTakeFirst();
        if (duplicate) {
          return sendProblem(reply, 409, "A user with that email already exists.");
        }
      }
      const patch = profilePatch(input, actorId);
      if (input.email && input.email.toLowerCase() !== (current.email ?? "").toLowerCase()) {
        patch.emailVerified = false;
      }
      const updated = await db
        .updateTable("user")
        .set(patch)
        .where("id", "=", id)
        .returningAll()
        .executeTakeFirstOrThrow();
      return { user: userSchema.parse(updated) };
    },
  );

  app.post(
    "/users/:id/ban",
    {
      schema: {
        tags: ["users"],
        params: idParams,
        body: userBanRequestSchema,
        response: {
          200: userDetailResponseSchema,
          400: problemDetailsSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authorizeUsers,
    },
    async (request, reply) => {
      const { id } = request.params;
      const actorId = request.pantryAuthContext!.user.id;
      if (id === actorId) {
        return sendProblem(reply, 400, "You cannot ban your own user account.");
      }
      if (request.body.banExpires && Date.parse(request.body.banExpires) <= Date.now()) {
        return sendProblem(reply, 400, "The ban expiry must be in the future.");
      }

      const connection = await pool.connect();
      try {
        await connection.query("BEGIN");
        const result = await connection.query(
          `UPDATE "user"
           SET banned = TRUE,
               "banReason" = $2,
               "banExpires" = $3,
               "updatedBy" = $4,
               "updatedAt" = $5
           WHERE id = $1
           RETURNING id`,
          [id, request.body.banReason, request.body.banExpires, actorId, new Date().toISOString()],
        );
        if (result.rowCount === 0) {
          await connection.query("ROLLBACK");
          return sendProblem(reply, 404, "The user was not found.");
        }
        await connection.query('DELETE FROM "session" WHERE "userId" = $1', [id]);
        await connection.query("COMMIT");
      } catch (reason) {
        await connection.query("ROLLBACK");
        throw reason;
      } finally {
        connection.release();
      }
      const user = await db
        .selectFrom("user")
        .selectAll()
        .where("id", "=", id)
        .executeTakeFirstOrThrow();
      return { user: userSchema.parse(user) };
    },
  );

  app.delete(
    "/users/:id/ban",
    {
      schema: {
        tags: ["users"],
        params: idParams,
        response: {
          200: userDetailResponseSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authorizeUsers,
    },
    async (request, reply) => {
      const actorId = request.pantryAuthContext!.user.id;
      const user = await db
        .updateTable("user")
        .set({
          banned: false,
          banReason: null,
          banExpires: null,
          updatedBy: actorId,
          updatedAt: new Date().toISOString(),
        })
        .where("id", "=", request.params.id)
        .returningAll()
        .executeTakeFirst();
      return user
        ? { user: userSchema.parse(user) }
        : sendProblem(reply, 404, "The user was not found.");
    },
  );

  app.delete(
    "/users",
    {
      schema: {
        tags: ["users"],
        body: userDeleteRequestSchema,
        response: { 200: userDeleteResponseSchema, 400: problemDetailsSchema },
      },
      preHandler: authorizeUsers,
    },
    async (request, reply) => {
      if (request.body.userIds.includes(request.pantryAuthContext!.user.id)) {
        return sendProblem(reply, 400, "Your own user cannot be deleted.");
      }
      const deleted = await db
        .deleteFrom("user")
        .where("id", "in", request.body.userIds)
        .returning("id")
        .execute();
      return reply.send({ deleted: deleted.map(({ id }) => id) });
    },
  );
}
