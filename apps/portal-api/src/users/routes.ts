import { randomBytes } from "node:crypto";
import {
  DEFAULT_PAGE_SIZE,
  paginationQuerySchema,
  problemDetailsSchema,
  RECENT_ITEM_LIMIT,
  formatName,
  recentItemsResponseSchema,
  recordRecentItemRequestSchema,
  userCreateSchema,
  userDeleteRequestSchema,
  userDeleteResponseSchema,
  userDetailResponseSchema,
  userListResponseSchema,
  userNamesResponseSchema,
  userBanRequestSchema,
  userSchema,
  userUpdateSchema,
  type AccessPermission,
  type User,
  type UserCreateInput,
  type UserUpdateInput,
  type RecentItem,
  type RecentItemReference,
} from "@thecaringplace/open-pantry-contracts";
import { jsonb, type Persistence } from "@thecaringplace/open-pantry-persistence";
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
import { getPersonById } from "../people/routes.js";
import { getFacilityById } from "../facilities/routes.js";
import { getServiceCategoryById, getServiceDefinitionById } from "../services/routes.js";
import { getTimeEntryById } from "../time-tracking/admin-routes.js";
import { loadVisits } from "../visits/routes.js";
import { hasResourceAccess } from "../auth/resource-access.js";
import type { SettingsStore } from "../settings/settings-store.js";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";

const USER_FILTER_FIELDS = new Set(
  Object.keys(userSchema.shape).filter((field) => field !== "recentItems"),
);
const idParams = z.object({ id: z.string().min(1) }).strict();
const namesQuerySchema = z.object({
  ids: z.union([z.string().min(1), z.array(z.string().min(1))]),
});

function formatRecentItemDate(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

function formatRecentItemAmount(value: number | string): string {
  const amount = typeof value === "number" ? value : Number(value);
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
}

function getUserById(db: Persistence["db"], id: string) {
  return db.selectFrom("user").selectAll().where("id", "=", id).executeTakeFirst();
}

const recentPages: Record<
  string,
  { label: string; all?: AccessPermission[]; any?: AccessPermission[] }
> = {
  "/portal/branding": { label: "Branding settings", all: ["manageSettings"] },
  "/portal/configuration": { label: "Configuration transfer", all: ["manageSettings"] },
  "/portal/income-bands": { label: "Income bands", all: ["manageSettings"] },
  "/portal/role-access": { label: "Role access", all: ["manageUsers"] },
  "/portal/fields": { label: "Field catalog", all: ["manageSettings"] },
  "/portal/settings/reports": {
    label: "Report settings",
    all: ["manageSettings", "viewReports"],
  },
  "/portal/financials/budget": { label: "Financial budgets", all: ["manageFinancials"] },
  "/portal/financials/settings": { label: "Financial settings", all: ["manageFinancials"] },
  "/portal/financials/summaries": { label: "Financial summaries", all: ["manageFinancials"] },
  "/portal/access-tokens": { label: "Access tokens" },
  "/portal/profile": { label: "My profile" },
  "/portal/my-volunteer": { label: "My volunteer profile" },
  "/portal/campaigns": { label: "Campaigns", all: ["manageFundraising"] },
  "/portal/donations": { label: "Donations", all: ["manageFundraising"] },
};

async function resolveRecentItem(
  db: Persistence["db"],
  reference: RecentItemReference,
  access: AccessPermission[],
  userId: string,
  settings: SettingsStore,
): Promise<RecentItem | null> {
  if (!reference.link.startsWith("/portal/") || /[\\?#]/.test(reference.link)) {
    return null;
  }

  if (reference.type === "page") {
    const page = reference.id === undefined ? recentPages[reference.link] : null;
    return page && (page.all ?? []).every((permission) => access.includes(permission))
      ? { ...reference, label: page.label }
      : null;
  }

  if (reference.type === "person") {
    const id = reference.id;
    if (!id || !hasResourceAccess(access, reference.type, "GET")) {
      return null;
    }
    const person = await getPersonById(
      db,
      id,
      access.includes("manageOperations"),
      access.includes("readContent") || access.includes("writeContent"),
      access.includes("manageFundraising"),
    );
    if (!person) {
      return null;
    }
    return { ...reference, label: formatName(person) };
  }

  if (reference.type === "visit") {
    const id = reference.id;
    if (!id || !hasResourceAccess(access, reference.type, "GET")) {
      return null;
    }
    const visit = (await loadVisits(db, [id]))[0];
    if (!visit || reference.link !== `/portal/visits/${encodeURIComponent(id)}`) {
      return null;
    }
    return {
      ...reference,
      label: `${visit.clientName} · Visit · ${visit.occurredAt.slice(0, 10)}`,
    };
  }

  if (reference.type === "facility") {
    const id = reference.id;
    if (!id || !hasResourceAccess(access, reference.type, "GET")) {
      return null;
    }
    const facility = await getFacilityById(db, id);
    return facility ? { ...reference, label: facility.name } : null;
  }

  if (reference.type === "service") {
    const id = reference.id;
    if (!id || !hasResourceAccess(access, reference.type, "GET")) {
      return null;
    }
    const service = await getServiceDefinitionById(db, id);
    return service ? { ...reference, label: service.name } : null;
  }

  if (reference.type === "serviceCategory") {
    const id = reference.id;
    if (!id || !hasResourceAccess(access, reference.type, "GET")) {
      return null;
    }
    const category = await getServiceCategoryById(db, id);
    return category ? { ...reference, label: category.name } : null;
  }

  if (reference.type === "user") {
    const id = reference.id;
    if (!id || !hasResourceAccess(access, reference.type, "GET")) {
      return null;
    }
    const user = await getUserById(db, id);
    return user ? { ...reference, label: user.name || user.email || user.id } : null;
  }

  if (reference.type === "timeEntry" || reference.type === "myTimeEntry") {
    const id = reference.id;
    if (!id || !hasResourceAccess(access, reference.type, "GET")) {
      return null;
    }
    const entry = await getTimeEntryById(
      db,
      id,
      userId,
      reference.type === "myTimeEntry" ? "self" : "admin",
      access.includes("manageUsers"),
    );
    if (!entry) {
      return null;
    }
    const date = new Date(entry.clockedInAt).toISOString().slice(0, 10);
    return {
      ...reference,
      label: `Time entry · ${date}`,
    };
  }

  if (reference.type === "report") {
    const id = reference.id;
    if (!id || !hasResourceAccess(access, reference.type, "GET")) {
      return null;
    }
    const configuration = await settings.readReports();
    const report = configuration.reports.find((candidate) => candidate.id === id);
    return report ? { ...reference, label: report.title } : null;
  }

  if (reference.type === "campaign") {
    const id = reference.id;
    if (
      !id ||
      !hasResourceAccess(access, reference.type, "GET") ||
      reference.link !== `/portal/campaigns/${encodeURIComponent(id)}`
    ) {
      return null;
    }
    const campaign = await db
      .selectFrom("campaigns")
      .select(["id", "name"])
      .where("id", "=", id)
      .executeTakeFirst();
    return campaign ? { ...reference, label: campaign.name } : null;
  }

  if (reference.type === "donation") {
    const id = reference.id;
    if (
      !id ||
      !hasResourceAccess(access, reference.type, "GET") ||
      reference.link !== `/portal/donations/${encodeURIComponent(id)}`
    ) {
      return null;
    }
    const donation = await db
      .selectFrom("donations")
      .innerJoin("people", "people.id", "donations.personId")
      .select([
        "donations.date",
        "donations.amount",
        "people.firstName",
        "people.middleName",
        "people.lastName",
      ])
      .where("donations.id", "=", id)
      .executeTakeFirst();
    if (!donation) {
      return null;
    }
    const date = formatRecentItemDate(donation.date);
    const amount = formatRecentItemAmount(donation.amount);
    return {
      ...reference,
      label: `${formatName(donation)} · Donation · ${amount} · ${date}`,
    };
  }

  return null;
}

async function resolveRecentItems(
  db: Persistence["db"],
  references: RecentItemReference[],
  access: AccessPermission[],
  userId: string,
  settings: SettingsStore,
): Promise<RecentItem[]> {
  const resolved = await Promise.all(
    references.map((reference) => resolveRecentItem(db, reference, access, userId, settings)),
  );
  return resolved.filter((item): item is RecentItem => item !== null);
}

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
    "/me/recent-items",
    {
      schema: {
        tags: ["users", "identity"],
        response: { 200: recentItemsResponseSchema, 401: problemDetailsSchema },
      },
      preHandler: authorizeAuthenticated,
    },
    async (request) => {
      const context = request.pantryAuthContext!;
      const user = await db
        .selectFrom("user")
        .select("recentItems")
        .where("id", "=", context.user.id)
        .executeTakeFirst();
      return {
        items: await resolveRecentItems(
          db,
          user?.recentItems ?? [],
          context.access,
          context.user.id,
          settings,
        ),
      };
    },
  );

  app.post(
    "/me/recent-items",
    {
      schema: {
        tags: ["users", "identity"],
        body: recordRecentItemRequestSchema,
        response: {
          200: recentItemsResponseSchema,
          400: problemDetailsSchema,
          401: problemDetailsSchema,
          403: problemDetailsSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authorizeAuthenticated,
    },
    async (request, reply) => {
      const context = request.pantryAuthContext!;
      const item = request.body.item;
      if (!(await resolveRecentItem(db, item, context.access, context.user.id, settings))) {
        return sendProblem(
          reply,
          404,
          "The requested recent item was not found or is unavailable.",
        );
      }

      const updatedItems = await db.transaction().execute(async (transaction) => {
        const user = await transaction
          .selectFrom("user")
          .select("recentItems")
          .where("id", "=", context.user.id)
          .forUpdate()
          .executeTakeFirst();
        if (!user) {
          return null;
        }
        const nextItems = [
          item,
          ...user.recentItems.filter(
            (recent) =>
              recent.type !== item.type ||
              (item.type === "page" ? recent.link !== item.link : recent.id !== item.id),
          ),
        ].slice(0, RECENT_ITEM_LIMIT);
        await transaction
          .updateTable("user")
          .set({ recentItems: jsonb(nextItems) })
          .where("id", "=", context.user.id)
          .execute();
        return nextItems;
      });
      if (!updatedItems) {
        return sendProblem(reply, 404, "The user was not found.");
      }
      return {
        items: await resolveRecentItems(
          db,
          updatedItems,
          context.access,
          context.user.id,
          settings,
        ),
      };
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
        .set({ ...profile, recentItems: jsonb(profile.recentItems) })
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
      const user = await getUserById(db, request.params.id);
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
