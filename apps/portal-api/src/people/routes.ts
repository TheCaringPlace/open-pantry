import { randomUUID } from "node:crypto";
import {
  findIncomeBand,
  peopleSearchQuerySchema,
  peopleSearchResponseSchema,
  peopleHouseholdSearchResponseSchema,
  personAssociationResponseSchema,
  personAssociationSchema,
  personCreateSchema,
  personListQuerySchema,
  personListResponseSchema,
  personSchema,
  personSelfUpdateSchema,
  personUpdateSchema,
  problemDetailsSchema,
  type Person,
} from "@thecaringplace/open-pantry-contracts";
import { jsonb, type Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { searchPattern } from "@thecaringplace/open-pantry-api-common/http/pagination.js";
import { advancedFilterCondition } from "@thecaringplace/open-pantry-api-common/http/pagination.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { PantryAuth } from "../auth/auth.js";
import { accessPreHandler, authenticatedPreHandler } from "../auth/routes.js";
import type { SettingsStore } from "../settings/settings-store.js";
import { z } from "zod";
import { sql } from "kysely";

const SEARCH_SIZE = 20;
const PAGE_SIZE = 50;
const idParams = z.object({ id: z.string().min(1) }).strict();
const PEOPLE_FILTER_FIELDS = new Set(Object.keys(personSchema.shape));
const OPERATIONS_ACCESS = "manageOperations";

function hasOperationsAccess(request: {
  pantryAuthContext: { roles: string[]; access: string[] } | null;
}) {
  const context = request.pantryAuthContext;
  return Boolean(context?.roles.includes("admin") || context?.access.includes(OPERATIONS_ACCESS));
}

function birthdayParts(birthday: string | null | undefined) {
  return birthday
    ? { birthdayMonth: Number(birthday.slice(5, 7)), birthdayDay: Number(birthday.slice(8, 10)) }
    : { birthdayMonth: null, birthdayDay: null };
}

function personForStorage(person: Person) {
  return {
    ...person,
    languages: jsonb(person.languages),
    customFields: jsonb(person.customFields),
  };
}

export function registerPeopleRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const { db, pool } = persistence;
  const authorizeCreate = accessPreHandler(auth, pool, settings, [
    "writeContent",
    "manageOperations",
  ]);
  const authorizeRead = accessPreHandler(auth, pool, settings, ["readContent", "manageOperations"]);
  const authenticate = authenticatedPreHandler(auth, pool, settings);
  const authorizeUsers = accessPreHandler(auth, pool, settings, "manageUsers");

  app.post(
    "/people",
    {
      schema: {
        tags: ["people"],
        body: personCreateSchema,
        response: { 201: personSchema },
      },
      preHandler: authorizeCreate,
    },
    async (request, reply) => {
      const actorId = request.pantryAuthContext!.user.id;
      const now = new Date().toISOString();
      const { household, ...input } = request.body;
      if (input.roles?.includes("volunteer") && !hasOperationsAccess(request)) {
        return sendProblem(reply, 403, "Operations access is required to manage volunteer roles.");
      }

      const person = await db.transaction().execute(async (transaction) => {
        const newHouseholdId = household ? randomUUID() : null;
        const householdId = newHouseholdId ?? input.householdId ?? null;
        if (household && newHouseholdId) {
          const incomeBandSettings = await settings.readIncomeBands();
          const incomeTotal = household.income.reduce((sum, item) => sum + item.amount, 0);
          const expenseTotal = household.expense.reduce((sum, item) => sum + item.amount, 0);
          await transaction
            .insertInto("households")
            .values({
              ...household,
              id: newHouseholdId,
              income: jsonb(household.income),
              expense: jsonb(household.expense),
              customFields: jsonb(household.customFields),
              incomeTotal,
              expenseTotal,
              incomeBand: findIncomeBand(
                incomeTotal,
                household.totalIndividuals,
                incomeBandSettings,
              ),
              createdBy: actorId,
              createdAt: now,
              updatedBy: actorId,
              updatedAt: now,
            })
            .execute();
        }

        const row = personSchema.parse({
          ...input,
          householdId,
          ...birthdayParts(input.birthday),
          id: randomUUID(),
          userId: null,
          createdBy: actorId,
          createdAt: now,
          updatedBy: actorId,
          updatedAt: now,
        });
        const created = await transaction
          .insertInto("people")
          .values(personForStorage(row))
          .returningAll()
          .executeTakeFirstOrThrow();
        return normalizePerson(created);
      });

      return reply.code(201).send(person);
    },
  );

  app.get(
    "/people",
    {
      schema: {
        tags: ["people"],
        querystring: personListQuerySchema,
        response: { 200: personListResponseSchema },
      },
      preHandler: authorizeRead,
    },
    async (request) => {
      const { cursor, householdId, role, search } = request.query;
      let query = db
        .selectFrom("people")
        .leftJoin("households", "households.id", "people.householdId")
        .selectAll("people")
        .select("households.displayName as householdName")
        .orderBy("people.id")
        .limit(PAGE_SIZE + 1);
      if (cursor) {
        query = query.where("people.id", ">", cursor);
      }
      if (householdId) {
        query = query.where("people.householdId", "=", householdId);
      }
      const visibleRole = hasOperationsAccess(request) ? role : "client";
      if (visibleRole) {
        query = query.where(sql<boolean>`people.roles @> ARRAY[${visibleRole}]::text[]`);
      }
      if (search) {
        const pattern = searchPattern(search);
        query = query.where((eb) =>
          eb.or([
            eb("people.firstName", "ilike", pattern),
            eb("people.middleName", "ilike", pattern),
            eb("people.lastName", "ilike", pattern),
            eb("people.legacyId", "ilike", pattern),
            eb("people.email", "ilike", pattern),
            eb("people.phone", "ilike", pattern),
          ]),
        );
      }
      for (const filter of request.query.filters ?? []) {
        query = query.where(advancedFilterCondition("people", filter, PEOPLE_FILTER_FIELDS));
      }
      const rows = await query.execute();
      const items = rows.slice(0, PAGE_SIZE).map((row) => ({
        ...normalizePerson(row),
        householdName: row.householdName,
      }));
      return {
        items,
        ...(rows.length > PAGE_SIZE && items.length ? { cursor: items.at(-1)!.id } : {}),
      };
    },
  );

  app.get(
    "/people/:id",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        response: { 200: personSchema, 404: problemDetailsSchema },
      },
      preHandler: authorizeRead,
    },
    async (request, reply) => {
      const person = await db
        .selectFrom("people")
        .selectAll()
        .where("id", "=", request.params.id)
        .$if(!hasOperationsAccess(request), (qb) =>
          qb.where(sql<boolean>`people.roles @> ARRAY['client']::text[]`),
        )
        .executeTakeFirst();
      return person
        ? normalizePerson(person)
        : sendProblem(reply, 404, "The requested person was not found.");
    },
  );

  app.patch(
    "/people/:id",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        body: personUpdateSchema,
        response: {
          200: personSchema,
          400: problemDetailsSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authorizeCreate,
    },
    async (request, reply) => {
      const current = await db
        .selectFrom("people")
        .selectAll()
        .where("id", "=", request.params.id)
        .executeTakeFirst();
      if (!current) {
        return sendProblem(reply, 404, "The requested person was not found.");
      }

      if (
        !hasOperationsAccess(request) &&
        (!current.roles.includes("client") || request.body.roles?.includes("volunteer"))
      ) {
        return sendProblem(reply, 404, "The requested person was not found.");
      }

      const validated = personCreateSchema.safeParse({ ...current, ...request.body });
      if (!validated.success) {
        return sendProblem(
          reply,
          400,
          validated.error.issues[0]?.message ?? "The person's participation roles are incomplete.",
        );
      }

      const patch = {
        ...request.body,
        ...(request.body.birthday === undefined ? {} : birthdayParts(request.body.birthday)),
        ...(request.body.languages === undefined
          ? {}
          : { languages: jsonb(request.body.languages) }),
        ...(request.body.customFields === undefined
          ? {}
          : { customFields: jsonb(request.body.customFields) }),
        updatedBy: request.pantryAuthContext!.user.id,
        updatedAt: new Date().toISOString(),
      };
      if (patch.roles?.includes("volunteer") && !hasOperationsAccess(request)) {
        return sendProblem(reply, 403, "Operations access is required to manage volunteer roles.");
      }
      const updated = await db
        .updateTable("people")
        .set(patch)
        .where("id", "=", request.params.id)
        .returningAll()
        .executeTakeFirstOrThrow();
      return normalizePerson(updated);
    },
  );

  app.delete(
    "/people/:id",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authorizeCreate,
    },
    async (request, reply) => {
      if (!hasOperationsAccess(request)) {
        const person = await db
          .selectFrom("people")
          .select("id")
          .where("id", "=", request.params.id)
          .where(sql<boolean>`roles @> ARRAY['client']::text[]`)
          .executeTakeFirst();
        if (!person) {
          return sendProblem(reply, 404, "The requested person was not found.");
        }
      }
      const result = await db
        .deleteFrom("people")
        .where("id", "=", request.params.id)
        .executeTakeFirst();
      return Number(result.numDeletedRows)
        ? reply.code(204).send(null)
        : sendProblem(reply, 404, "The requested person was not found.");
    },
  );

  app.get(
    "/people/search",
    {
      schema: {
        tags: ["people"],
        querystring: peopleSearchQuerySchema,
        response: { 200: peopleSearchResponseSchema },
      },
      preHandler: accessPreHandler(auth, persistence.pool, settings, [
        "readContent",
        "manageOperations",
      ]),
    },
    async (request) => {
      const { search } = request.query;
      const terms = search.split(/\s+/);
      let query = persistence.db
        .selectFrom("people")
        .select(["id", "firstName", "middleName", "lastName", "roles"])
        .orderBy("lastName")
        .orderBy("firstName")
        .orderBy("id")
        .limit(SEARCH_SIZE + 1);
      for (const term of terms) {
        const pattern = searchPattern(term);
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
      if (!hasOperationsAccess(request)) {
        query = query.where(sql<boolean>`roles @> ARRAY['client']::text[]`);
      }
      const rows = await query.execute();
      return {
        people: rows.slice(0, SEARCH_SIZE),
        hasMore: rows.length > SEARCH_SIZE,
      };
    },
  );

  app.get(
    "/people/household-search",
    {
      schema: {
        tags: ["people", "households"],
        querystring: peopleSearchQuerySchema,
        response: { 200: peopleHouseholdSearchResponseSchema },
      },
      preHandler: authorizeRead,
    },
    async (request) => {
      const { search } = request.query;
      let peopleQuery = db
        .selectFrom("people")
        .select(["id", "firstName", "middleName", "lastName"])
        .where(sql<boolean>`roles @> ARRAY['client']::text[]`)
        .orderBy("lastName")
        .orderBy("firstName")
        .orderBy("id")
        .limit(9);
      for (const term of search.split(/\s+/)) {
        const pattern = searchPattern(term);
        peopleQuery = peopleQuery.where((eb) =>
          eb.or([
            eb("firstName", "ilike", pattern),
            eb("middleName", "ilike", pattern),
            eb("lastName", "ilike", pattern),
          ]),
        );
      }
      const [people, households] = await Promise.all([
        peopleQuery.execute(),
        db
          .selectFrom("households")
          .select(["id", "displayName"])
          .where("displayName", "ilike", searchPattern(search))
          .orderBy("displayName")
          .orderBy("id")
          .limit(9)
          .execute(),
      ]);
      return {
        people: people.slice(0, 8),
        households: households.slice(0, 8),
        hasMorePeople: people.length > 8,
        hasMoreHouseholds: households.length > 8,
      };
    },
  );

  app.get(
    "/me/person",
    {
      schema: { tags: ["people"], response: { 200: personAssociationResponseSchema } },
      preHandler: authenticate,
    },
    async (request) => {
      const person = await db
        .selectFrom("people")
        .selectAll()
        .where("userId", "=", request.pantryAuthContext!.user.id)
        .where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`)
        .executeTakeFirst();
      return { person: person ? normalizePerson(person) : null };
    },
  );

  app.patch(
    "/me/person",
    {
      schema: {
        tags: ["people"],
        body: personSelfUpdateSchema,
        response: { 200: personAssociationResponseSchema, 404: problemDetailsSchema },
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      const actorId = request.pantryAuthContext!.user.id;
      const patch = {
        ...request.body,
        ...(request.body.birthday === undefined ? {} : birthdayParts(request.body.birthday)),
        ...(request.body.languages === undefined
          ? {}
          : { languages: jsonb(request.body.languages) }),
        ...(request.body.customFields === undefined
          ? {}
          : { customFields: jsonb(request.body.customFields) }),
        updatedBy: actorId,
        updatedAt: new Date().toISOString(),
      };
      const person = await db
        .updateTable("people")
        .set(patch)
        .where("userId", "=", actorId)
        .where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`)
        .returningAll()
        .executeTakeFirst();
      return person
        ? { person: normalizePerson(person) }
        : sendProblem(reply, 404, "Your account is not associated with a volunteer person.");
    },
  );

  app.get(
    "/users/:id/person",
    {
      schema: {
        tags: ["users", "people"],
        params: idParams,
        response: { 200: personAssociationResponseSchema },
      },
      preHandler: authorizeUsers,
    },
    async (request) => {
      if (!hasOperationsAccess(request)) {
        return { person: null };
      }
      const person = await db
        .selectFrom("people")
        .selectAll()
        .where("userId", "=", request.params.id)
        .where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`)
        .executeTakeFirst();
      return { person: person ? normalizePerson(person) : null };
    },
  );

  app.put(
    "/users/:id/person",
    {
      schema: {
        tags: ["users", "people"],
        params: idParams,
        body: personAssociationSchema,
        response: {
          200: personAssociationResponseSchema,
          404: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
      preHandler: authorizeUsers,
    },
    async (request, reply) => {
      if (!hasOperationsAccess(request)) {
        return sendProblem(
          reply,
          403,
          "Operations access is required to manage person associations.",
        );
      }
      const { id: userId } = request.params;
      const { personId } = request.body;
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
        if (personId) {
          const person = await transaction
            .selectFrom("people")
            .select(["id", "userId", "roles"])
            .where("id", "=", personId)
            .forUpdate()
            .executeTakeFirst();
          if (!person || !person.roles.includes("volunteer")) {
            return { error: "missing-person" as const };
          }
          if (person.userId && person.userId !== userId) {
            return { error: "linked" as const };
          }
        }
        await transaction
          .updateTable("people")
          .set({ userId: null, updatedBy: actorId, updatedAt: new Date().toISOString() })
          .where("userId", "=", userId)
          .execute();
        if (!personId) {
          return { person: null };
        }
        const person = await transaction
          .updateTable("people")
          .set({ userId, updatedBy: actorId, updatedAt: new Date().toISOString() })
          .where("id", "=", personId)
          .returningAll()
          .executeTakeFirstOrThrow();
        return { person: normalizePerson(person) };
      });
      if ("error" in linked) {
        return sendProblem(
          reply,
          linked.error === "linked" ? 409 : 404,
          linked.error === "linked"
            ? "That person is already associated with another user."
            : "The user or volunteer person was not found.",
        );
      }
      return linked;
    },
  );
}

function normalizePerson(row: Person) {
  return personSchema.parse({
    ...row,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  });
}
