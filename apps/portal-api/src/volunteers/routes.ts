import { randomUUID } from "node:crypto";
import {
  problemDetailsSchema,
  volunteerAssociationResponseSchema,
  volunteerAssociationSchema,
  volunteerCreateSchema,
  volunteerDetailResponseSchema,
  volunteerListQuerySchema,
  volunteerListResponseSchema,
  volunteerNamesResponseSchema,
  volunteerSchema,
  volunteerSelfUpdateSchema,
  volunteerUpdateSchema,
  type Volunteer,
} from "@thecaringplace/open-pantry-contracts";
import { jsonb, type Persistence } from "@thecaringplace/open-pantry-persistence";
import { z } from "zod";
import type { PantryAuth } from "../auth/auth.js";
import { accessPreHandler, authenticatedPreHandler } from "../auth/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { searchPattern } from "@thecaringplace/open-pantry-api-common/http/pagination.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { SettingsStore } from "../settings/settings-store.js";

const idParams = z.object({ id: z.string().min(1) }).strict();
const PAGE_SIZE = 50;

function volunteerForStorage(volunteer: Volunteer) {
  return {
    ...volunteer,
    languages: jsonb(volunteer.languages),
    customFields: jsonb(volunteer.customFields),
  };
}

function patchForStorage(patch: Partial<Volunteer>) {
  const cleanPatch = Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  ) as Partial<Volunteer>;
  return {
    ...cleanPatch,
    ...(cleanPatch.languages === undefined ? {} : { languages: jsonb(cleanPatch.languages) }),
    ...(cleanPatch.customFields === undefined
      ? {}
      : { customFields: jsonb(cleanPatch.customFields) }),
  };
}

function cleanVolunteerPatch(input: unknown): Partial<Volunteer> {
  const parsed = volunteerSchema.partial().parse(input);
  return Object.fromEntries(
    Object.entries(parsed).filter(([, value]) => value !== undefined),
  ) as Partial<Volunteer>;
}

function birthdayParts(birthday: string | null) {
  return birthday
    ? { birthdayMonth: Number(birthday.slice(5, 7)), birthdayDay: Number(birthday.slice(8, 10)) }
    : { birthdayMonth: null, birthdayDay: null };
}

export function registerVolunteerRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const { db, pool } = persistence;
  const authorizeOperations = accessPreHandler(auth, pool, settings, "manageOperations");
  const authorizeUsers = accessPreHandler(auth, pool, settings, "manageUsers");
  const authenticate = authenticatedPreHandler(auth, pool, settings);

  app.get(
    "/volunteers",
    {
      schema: {
        tags: ["volunteers"],
        querystring: volunteerListQuerySchema,
        response: { 200: volunteerListResponseSchema },
      },
      preHandler: authorizeOperations,
    },
    async (request) => {
      const { cursor, search } = request.query;
      let query = db
        .selectFrom("volunteers")
        .selectAll()
        .orderBy("id")
        .limit(PAGE_SIZE + 1);
      if (cursor) {
        query = query.where("id", ">", cursor);
      }
      if (search) {
        const pattern = searchPattern(search);
        query = query.where((eb) =>
          eb.or([
            eb("firstName", "ilike", pattern),
            eb("middleName", "ilike", pattern),
            eb("lastName", "ilike", pattern),
            eb("email", "ilike", pattern),
            eb("phone", "ilike", pattern),
          ]),
        );
      }
      const rows = await query.execute();
      const items = rows.slice(0, PAGE_SIZE).map((row) => volunteerSchema.parse(row));
      return {
        items,
        ...(rows.length > PAGE_SIZE && items.length ? { cursor: items.at(-1)!.id } : {}),
      };
    },
  );

  app.get(
    "/volunteers/names",
    {
      schema: {
        tags: ["volunteers"],
        response: { 200: volunteerNamesResponseSchema },
      },
      preHandler: authorizeUsers,
    },
    async () => {
      const rows = await db
        .selectFrom("volunteers")
        .select(["id", "firstName", "middleName", "lastName"])
        .where("status", "=", "active")
        .orderBy("lastName")
        .limit(500)
        .execute();
      return {
        volunteers: rows.map((volunteer) => ({
          id: volunteer.id,
          name:
            [volunteer.firstName, volunteer.middleName, volunteer.lastName]
              .filter(Boolean)
              .join(" ") || volunteer.id,
        })),
      };
    },
  );

  app.post(
    "/volunteers",
    {
      schema: {
        tags: ["volunteers"],
        body: volunteerCreateSchema,
        response: { 201: volunteerDetailResponseSchema },
      },
      preHandler: authorizeOperations,
    },
    async (request, reply) => {
      const actorId = request.pantryAuthContext!.user.id;
      const now = new Date().toISOString();
      const row = volunteerSchema.parse({
        ...request.body,
        ...birthdayParts(request.body.birthday),
        id: randomUUID(),
        userId: null,
        createdBy: actorId,
        createdAt: now,
        updatedBy: actorId,
        updatedAt: now,
      });
      const created = await db
        .insertInto("volunteers")
        .values(volunteerForStorage(row))
        .returningAll()
        .executeTakeFirstOrThrow();
      return reply.code(201).send({ volunteer: volunteerSchema.parse(created) });
    },
  );

  app.get(
    "/volunteers/:id",
    {
      schema: {
        tags: ["volunteers"],
        params: idParams,
        response: { 200: volunteerDetailResponseSchema, 404: problemDetailsSchema },
      },
      preHandler: authorizeOperations,
    },
    async (request, reply) => {
      const volunteer = await db
        .selectFrom("volunteers")
        .selectAll()
        .where("id", "=", request.params.id)
        .executeTakeFirst();
      return volunteer
        ? { volunteer: volunteerSchema.parse(volunteer) }
        : sendProblem(reply, 404, "The volunteer was not found.");
    },
  );

  app.patch(
    "/volunteers/:id",
    {
      schema: {
        tags: ["volunteers"],
        params: idParams,
        body: volunteerUpdateSchema,
        response: { 200: volunteerDetailResponseSchema, 404: problemDetailsSchema },
      },
      preHandler: authorizeOperations,
    },
    async (request, reply) => {
      const actorId = request.pantryAuthContext!.user.id;
      const patch = cleanVolunteerPatch({
        ...request.body,
        ...(request.body.birthday === undefined ? {} : birthdayParts(request.body.birthday)),
        updatedBy: actorId,
        updatedAt: new Date().toISOString(),
      });
      const updated = await db
        .updateTable("volunteers")
        .set(patchForStorage(patch))
        .where("id", "=", request.params.id)
        .returningAll()
        .executeTakeFirst();
      return updated
        ? { volunteer: volunteerSchema.parse(updated) }
        : sendProblem(reply, 404, "The volunteer was not found.");
    },
  );

  app.get(
    "/me/volunteer",
    {
      schema: {
        tags: ["volunteers"],
        response: { 200: volunteerAssociationResponseSchema },
      },
      preHandler: authenticate,
    },
    async (request) => {
      const volunteer = await db
        .selectFrom("volunteers")
        .selectAll()
        .where("userId", "=", request.pantryAuthContext!.user.id)
        .executeTakeFirst();
      return { volunteer: volunteer ? volunteerSchema.parse(volunteer) : null };
    },
  );

  app.patch(
    "/me/volunteer",
    {
      schema: {
        tags: ["volunteers"],
        body: volunteerSelfUpdateSchema,
        response: {
          200: volunteerAssociationResponseSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      const actorId = request.pantryAuthContext!.user.id;
      const patch = cleanVolunteerPatch({
        ...request.body,
        ...(request.body.birthday === undefined ? {} : birthdayParts(request.body.birthday)),
        updatedBy: actorId,
        updatedAt: new Date().toISOString(),
      });
      const volunteer = await db
        .updateTable("volunteers")
        .set(patchForStorage(patch))
        .where("userId", "=", actorId)
        .returningAll()
        .executeTakeFirst();
      return volunteer
        ? { volunteer: volunteerSchema.parse(volunteer) }
        : sendProblem(reply, 404, "Your account is not associated with a volunteer record.");
    },
  );

  app.get(
    "/users/:id/volunteer",
    {
      schema: {
        tags: ["users", "volunteers"],
        params: idParams,
        response: { 200: volunteerAssociationResponseSchema },
      },
      preHandler: authorizeUsers,
    },
    async (request) => {
      const volunteer = await db
        .selectFrom("volunteers")
        .selectAll()
        .where("userId", "=", request.params.id)
        .executeTakeFirst();
      return { volunteer: volunteer ? volunteerSchema.parse(volunteer) : null };
    },
  );

  app.put(
    "/users/:id/volunteer",
    {
      schema: {
        tags: ["users", "volunteers"],
        params: idParams,
        body: volunteerAssociationSchema,
        response: {
          200: volunteerAssociationResponseSchema,
          404: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
      preHandler: authorizeUsers,
    },
    async (request, reply) => {
      const { id: userId } = request.params;
      const { volunteerId } = request.body;
      const actorId = request.pantryAuthContext!.user.id;
      const linked = await db.transaction().execute(async (transaction) => {
        const user = await transaction
          .selectFrom("user")
          .select("id")
          .where("id", "=", userId)
          .executeTakeFirst();
        if (!user) {
          return { error: "missing-user" as const };
        }
        if (volunteerId) {
          const volunteer = await transaction
            .selectFrom("volunteers")
            .select(["id", "userId"])
            .where("id", "=", volunteerId)
            .forUpdate()
            .executeTakeFirst();
          if (!volunteer) {
            return { error: "missing-volunteer" as const };
          }
          if (volunteer.userId && volunteer.userId !== userId) {
            return { error: "linked" as const };
          }
        }
        await transaction
          .updateTable("volunteers")
          .set({ userId: null, updatedBy: actorId, updatedAt: new Date().toISOString() })
          .where("userId", "=", userId)
          .execute();
        if (!volunteerId) {
          return { volunteer: null };
        }
        const now = new Date().toISOString();
        const volunteer = await transaction
          .updateTable("volunteers")
          .set({ userId, updatedBy: actorId, updatedAt: now })
          .where("id", "=", volunteerId)
          .returningAll()
          .executeTakeFirstOrThrow();
        return { volunteer: volunteerSchema.parse(volunteer) };
      });
      if ("error" in linked) {
        return sendProblem(
          reply,
          linked.error === "linked" ? 409 : 404,
          linked.error === "linked"
            ? "That volunteer record is already associated with another user."
            : "The user or volunteer was not found.",
        );
      }
      return linked;
    },
  );
}
