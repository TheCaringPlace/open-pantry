import { requirePantryAuthContext } from "../auth/auth-context.js";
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
  type UserUpdateRequest,
  type RecentItem,
  type RecentItemReference,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import { z } from "zod";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import { accessPreHandler, authenticatedPreHandler } from "../auth/routes.js";
import { hasAllPermissions, hasPermission, type PermissionContext } from "../auth/permissions.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { FastifyReply } from "fastify";
import { createUser } from "./service.js";
import { getPersonById } from "../people/routes.js";
import { getTimeEntryById } from "../time-tracking/admin-routes.js";
import { loadVisits } from "../visits/routes.js";
import { hasResourceAccess } from "../auth/resource-access.js";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";

const idParams = z.object({ id: z.string().min(1) });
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

function getUserById(persistence: Persistence, id: string) {
  return persistence.userRepository.getById(id);
}

const recentPages: Record<
  string,
  { label: string; all?: AccessPermission[]; any?: AccessPermission[] }
> = {
  "/settings/branding": { label: "Branding settings", all: ["manageSettings"] },
  "/settings/import-export": { label: "Configuration transfer", all: ["manageSettings"] },
  "/settings/income-bands": { label: "Income bands", all: ["manageSettings"] },
  "/settings/roles": { label: "Role access", all: ["manageUsers"] },
  "/settings/fields": { label: "Field catalog", all: ["manageSettings"] },
  "/settings/reports": {
    label: "Report settings",
    all: ["manageSettings", "viewReports"],
  },
  "/finance/budgets": { label: "Financial budgets", all: ["manageFinancials"] },
  "/finance/categories": { label: "Financial settings", all: ["manageFinancials"] },
  "/finance/summaries": { label: "Financial summaries", all: ["manageFinancials"] },
  "/account/access-tokens": { label: "Access tokens" },
  "/me": { label: "My profile" },
  "/me/volunteer": { label: "My volunteer profile" },
  "/fundraising/campaigns": { label: "Campaigns", all: ["manageFundraising"] },
  "/fundraising/donations": { label: "Donations", all: ["manageFundraising"] },
};

async function resolveRecentItem(
  persistence: Persistence,
  reference: RecentItemReference,
  context: PermissionContext,
  userId: string,
  settings: Persistence["settingsRepository"],
): Promise<RecentItem | null> {
  const { access } = context;
  if (!reference.link.startsWith("/") || /[\\?#]/.test(reference.link)) {
    return null;
  }

  if (reference.type === "page") {
    const page = reference.id === undefined ? recentPages[reference.link] : null;
    return page && hasAllPermissions(context, page.all ?? [])
      ? { ...reference, label: page.label }
      : null;
  }

  if (reference.type === "person") {
    const id = reference.id;
    if (!id || !hasResourceAccess(access, reference.type, "GET")) {
      return null;
    }
    const person = await getPersonById(
      persistence,
      id,
      hasPermission(context, "manageOperations"),
      hasPermission(context, "readContent"),
      hasPermission(context, "manageFundraising"),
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
    const visit = (await loadVisits(persistence, [id]))[0];
    if (!visit || reference.link !== `/visits/${encodeURIComponent(id)}`) {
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
    const facility = await persistence.facilityRepository.getById(id);
    return facility ? { ...reference, label: facility.name } : null;
  }

  if (reference.type === "service") {
    const id = reference.id;
    if (!id || !hasResourceAccess(access, reference.type, "GET")) {
      return null;
    }
    const service = await persistence.serviceDefinitionRepository.getById(id);
    return service ? { ...reference, label: service.name } : null;
  }

  if (reference.type === "serviceCategory") {
    const id = reference.id;
    if (!id || !hasResourceAccess(access, reference.type, "GET")) {
      return null;
    }
    const category = await persistence.serviceCategoryRepository.getById(id);
    return category ? { ...reference, label: category.name } : null;
  }

  if (reference.type === "user") {
    const id = reference.id;
    if (!id || !hasResourceAccess(access, reference.type, "GET")) {
      return null;
    }
    const user = await getUserById(persistence, id);
    return user ? { ...reference, label: user.name || user.email || user.id } : null;
  }

  if (reference.type === "timeEntry" || reference.type === "myTimeEntry") {
    const id = reference.id;
    if (!id || !hasResourceAccess(access, reference.type, "GET")) {
      return null;
    }
    const entry = await getTimeEntryById(
      persistence,
      id,
      userId,
      reference.type === "myTimeEntry" ? "self" : "admin",
      hasPermission(context, "manageUsers"),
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
      reference.link !== `/fundraising/campaigns/${encodeURIComponent(id)}`
    ) {
      return null;
    }
    const campaign = await persistence.campaignRepository.getNameById(id);
    return campaign ? { ...reference, label: campaign.name } : null;
  }

  const id = reference.id;
  if (
    !id ||
    !hasResourceAccess(access, reference.type, "GET") ||
    reference.link !== `/fundraising/donations/${encodeURIComponent(id)}`
  ) {
    return null;
  }
  const donation = await persistence.donationRepository.getByIdWithDonor(id);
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

async function resolveRecentItems(
  persistence: Persistence,
  references: RecentItemReference[],
  context: PermissionContext,
  userId: string,
  settings: Persistence["settingsRepository"],
): Promise<RecentItem[]> {
  const resolved = await Promise.all(
    references.map((reference) =>
      resolveRecentItem(persistence, reference, context, userId, settings),
    ),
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

function profilePatch(input: UserUpdateRequest, actorId: string): Partial<User> {
  const parsed = userUpdateSchema.parse({
    ...input,
  });
  return Object.fromEntries(
    Object.entries({ ...parsed, updatedBy: actorId, updatedAt: new Date().toISOString() }).filter(
      ([, value]) => value !== undefined,
    ),
  ) as Partial<User>;
}

async function updateUserProfile(
  persistence: Persistence,
  settings: Persistence["settingsRepository"],
  reply: FastifyReply,
  userId: string,
  actorId: string,
  current: User,
  input: UserUpdateRequest,
): Promise<FastifyReply | { user: User }> {
  if (userId === actorId && input.role !== undefined && input.role !== current.role) {
    return sendProblem(reply, 403, "You cannot change your own access role.");
  }
  if (input.role !== undefined) {
    const roleConfiguration = await settings.readRoleAccess();
    if (input.role !== "admin" && !roleConfiguration.roles.some((role) => role.id === input.role)) {
      return sendProblem(reply, 400, "Choose a configured role.");
    }
  }
  if (input.email && input.email.toLowerCase() !== current.email.toLowerCase()) {
    const duplicate = await persistence.userRepository.findDuplicateEmail(input.email, userId);
    if (duplicate) {
      return sendProblem(reply, 409, "A user with that email already exists.");
    }
  }

  const patch = profilePatch(input, actorId);
  if (input.email && input.email.toLowerCase() !== current.email.toLowerCase()) {
    patch.emailVerified = false;
  }
  const updated = await persistence.userRepository.updateOrThrow(userId, patch);
  return { user: userSchema.parse(updated) };
}

export function registerUserRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: Persistence["settingsRepository"],
): void {
  const authorizeUsers = accessPreHandler(auth, persistence, settings, "manageUsers");
  const authorizeAuthenticated = authenticatedPreHandler(auth, persistence, settings);
  const authorizeNames = accessPreHandler(auth, persistence, settings, [
    "readContent",
    "writeContent",
    "manageUsers",
    "manageOperations",
    "manageFundraising",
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
      const context = requirePantryAuthContext(request);
      const user = await persistence.userRepository.getById(context.user.id);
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
      const context = requirePantryAuthContext(request);
      const actorId = context.user.id;
      const existing = await persistence.userRepository.getById(actorId);
      if (!existing) {
        return sendProblem(reply, 404, "The user was not found.");
      }

      const current = userSchema.parse(existing);
      const input = request.body;
      return updateUserProfile(persistence, settings, reply, actorId, actorId, current, input);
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
      const context = requirePantryAuthContext(request);
      const user = await persistence.userRepository.getRecentItems(context.user.id);
      return {
        items: await resolveRecentItems(
          persistence,
          user?.recentItems ?? [],
          context,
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
      const context = requirePantryAuthContext(request);
      const item = request.body.item;
      if (!(await resolveRecentItem(persistence, item, context, context.user.id, settings))) {
        return sendProblem(
          reply,
          404,
          "The requested recent item was not found or is unavailable.",
        );
      }

      const updatedItems = await persistence.userRepository.recordRecentItem(
        context.user.id,
        item,
        RECENT_ITEM_LIMIT,
      );
      if (!updatedItems) {
        return sendProblem(reply, 404, "The user was not found.");
      }
      return {
        items: await resolveRecentItems(
          persistence,
          updatedItems,
          context,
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
      const rows = await persistence.userRepository.list({
        cursor,
        search,
        pageSize,
        filters: request.query.filters,
      });
      const items = rows.slice(0, pageSize).map((row) => userSchema.parse(row));
      const lastItem = items.at(-1);
      return {
        items,
        ...(rows.length > pageSize && lastItem ? { cursor: lastItem.id } : {}),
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
      const rows = await persistence.userRepository.listNames(ids.slice(0, 100));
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
      const duplicate = await persistence.userRepository.findDuplicateEmail(input.email);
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

      const actorId = requirePantryAuthContext(request).user.id;
      const { user } = await createUser(auth, {
        email: input.email,
        // The user chooses their own password through the emailed one-time setup link.
        password: randomBytes(32).toString("base64url"),
        name: input.name,
      });
      let invited = false;
      try {
        await auth.api.requestPasswordReset({
          body: {
            email: input.email,
            redirectTo: new URL("/set-password", config.publicAppUrl).toString(),
          },
        });
        invited = true;
      } catch (reason) {
        request.log.error({ err: reason, userId: user.id }, "User created but setup email failed");
      }
      // A new account cannot sign in until the user sets their own password, so the status
      // records whether the invitation email actually reached them.
      const profile = profileForCreate(
        { ...input, status: invited ? "active" : "pending_invitation" },
        user.id,
        actorId,
      );
      const created = await persistence.userRepository.updateOrThrow(user.id, profile);
      if (!invited) {
        return sendProblem(
          reply,
          503,
          "The user was created, but the password setup email could not be sent. The account stays in the pending invitation state and cannot sign in until you resend the invitation or change its status.",
        );
      }
      return reply.code(201).send({ user: userSchema.parse(created) });
    },
  );

  app.post(
    "/users/:id/resend-invite",
    {
      schema: {
        tags: ["users"],
        params: idParams,
        response: {
          200: userDetailResponseSchema,
          404: problemDetailsSchema,
          409: problemDetailsSchema,
          503: problemDetailsSchema,
        },
      },
      preHandler: authorizeUsers,
    },
    async (request, reply) => {
      const { id } = request.params;
      const existing = await persistence.userRepository.getById(id);
      if (!existing) {
        return sendProblem(reply, 404, "The user was not found.");
      }
      const current = userSchema.parse(existing);
      if (current.status !== "pending_invitation") {
        return sendProblem(reply, 409, "Only pending invitations can be resent.");
      }
      try {
        await auth.api.requestPasswordReset({
          body: {
            email: current.email,
            redirectTo: new URL("/set-password", config.publicAppUrl).toString(),
          },
        });
      } catch (reason) {
        request.log.error({ err: reason, userId: id }, "Invitation email could not be sent");
        return sendProblem(
          reply,
          503,
          "The invitation email could not be sent. Check email delivery and try again.",
        );
      }
      const updated = await persistence.userRepository.update(id, {
        status: "active",
        updatedBy: requirePantryAuthContext(request).user.id,
        updatedAt: new Date().toISOString(),
      });
      return { user: userSchema.parse(updated ?? existing) };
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
      const actor = requirePantryAuthContext(request);
      if (request.params.id !== actor.user.id && !hasPermission(actor, "manageUsers")) {
        return sendProblem(reply, 403, "User management access is required.");
      }
      const user = await getUserById(persistence, request.params.id);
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
      const existing = await persistence.userRepository.getById(id);
      if (!existing) {
        return sendProblem(reply, 404, "The user was not found.");
      }
      const input = request.body;
      const actorId = requirePantryAuthContext(request).user.id;
      const current = userSchema.parse(existing);
      if (id !== actorId && !hasPermission(request.pantryAuthContext, "manageUsers")) {
        return sendProblem(reply, 403, "User management access is required.");
      }
      return updateUserProfile(persistence, settings, reply, id, actorId, current, input);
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
      const actorId = requirePantryAuthContext(request).user.id;
      if (id === actorId) {
        return sendProblem(reply, 400, "You cannot ban your own user account.");
      }
      if (request.body.banExpires && Date.parse(request.body.banExpires) <= Date.now()) {
        return sendProblem(reply, 400, "The ban expiry must be in the future.");
      }

      const banned = await persistence.userRepository.ban(
        id,
        request.body.banReason,
        request.body.banExpires ?? null,
        actorId,
        new Date().toISOString(),
      );
      if (!banned) {
        return sendProblem(reply, 404, "The user was not found.");
      }
      const user = await persistence.userRepository.getById(id);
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
      const actorId = requirePantryAuthContext(request).user.id;
      const user = await persistence.userRepository.update(request.params.id, {
        banned: false,
        banReason: null,
        banExpires: null,
        updatedBy: actorId,
        updatedAt: new Date().toISOString(),
      });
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
      if (request.body.userIds.includes(requirePantryAuthContext(request).user.id)) {
        return sendProblem(reply, 400, "Your own user cannot be deleted.");
      }
      const deleted = await persistence.userRepository.deleteMany(request.body.userIds);
      return reply.send({ deleted: deleted.map(({ id }) => id) });
    },
  );
}
