import { randomUUID } from "node:crypto";
import {
  findIncomeBand,
  peopleSearchQuerySchema,
  peopleSearchResponseSchema,
  personAssociationResponseSchema,
  personAssociationSchema,
  personCreateSchema,
  personListQuerySchema,
  personListResponseSchema,
  personSchema,
  personSelfUpdateSchema,
  personUpdateSchema,
  problemDetailsSchema,
  DEFAULT_PAGE_SIZE,
  type Person,
  type HouseholdMemberDetails,
} from "@thecaringplace/open-pantry-contracts";
import { jsonb, type Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { searchPattern } from "@thecaringplace/open-pantry-api-common/http/pagination.js";
import { advancedFilterCondition } from "@thecaringplace/open-pantry-api-common/http/pagination.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { PantryAuth } from "../auth/auth.js";
import {
  accessPreHandler,
  authenticatedPreHandler,
  resourceAccessPreHandler,
} from "../auth/routes.js";
import type { SettingsStore } from "../settings/settings-store.js";
import { z } from "zod";
import { sql } from "kysely";
import type { Transaction } from "kysely";
import type { PersistenceDatabase } from "@thecaringplace/open-pantry-persistence";

const SEARCH_SIZE = 20;
const idParams = z.object({ id: z.string().min(1) }).strict();
const PEOPLE_FILTER_FIELDS = new Set(
  Object.keys(personSchema.shape).filter((key) => key !== "householdMembers"),
);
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
  const { householdMembers: _householdMembers, ...storedPerson } = person;
  return {
    ...storedPerson,
    income: jsonb(person.income),
    expense: jsonb(person.expense),
    incomeBand: jsonb(person.incomeBand),
    documentation: jsonb(person.documentation),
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
  const authorizeRead = accessPreHandler(auth, pool, settings, [
    "readContent",
    "manageOperations",
    "manageFundraising",
  ]);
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
      const { householdMembers, ...input } = request.body;
      if (input.roles?.includes("volunteer") && !hasOperationsAccess(request)) {
        return sendProblem(reply, 403, "Operations access is required to manage volunteer roles.");
      }

      const incomeBandSettings = await settings.readIncomeBands();
      const row = await db.transaction().execute(async (transaction) => {
        const income = input.income ?? [];
        const expense = input.expense ?? [];
        const incomeTotal = income.reduce((sum, item) => sum + item.amount, 0);
        const expenseTotal = expense.reduce((sum, item) => sum + item.amount, 0);
        const person = personSchema.parse({
          ...input,
          incomeTotal,
          expenseTotal,
          incomeBand: findIncomeBand(
            incomeTotal,
            householdMembers.filter(({ active }) => active).length + 1,
            incomeBandSettings,
          ),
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
          .values(personForStorage({ ...person, householdMembers: [] }))
          .returningAll()
          .executeTakeFirstOrThrow();
        await replaceHouseholdMembers(transaction, person.id, householdMembers, actorId, now);
        return created;
      });

      return reply.code(201).send(await loadPerson(db, row));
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
      const { cursor, role, search } = request.query;
      const pageSize = request.query.pageSize ?? DEFAULT_PAGE_SIZE;
      let query = db
        .selectFrom("people")
        .selectAll("people")
        .orderBy("people.id")
        .limit(pageSize + 1);
      if (cursor) {
        query = query.where("people.id", ">", cursor);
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
      const items = await loadPeople(db, rows.slice(0, pageSize));
      return {
        items,
        ...(rows.length > pageSize && items.length ? { cursor: items.at(-1)!.id } : {}),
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
      preHandler: resourceAccessPreHandler(auth, pool, settings, "person"),
    },
    async (request, reply) => {
      const person = await getPersonById(db, request.params.id, hasOperationsAccess(request));
      return person ? person : sendProblem(reply, 404, "The requested person was not found.");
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

      const currentMembers = await db
        .selectFrom("householdMembers")
        .selectAll()
        .where("personId", "=", current.id)
        .execute();
      const validated = personCreateSchema.safeParse({
        ...current,
        householdMembers: currentMembers,
        ...request.body,
      });
      if (!validated.success) {
        return sendProblem(
          reply,
          400,
          validated.error.issues[0]?.message ?? "The person's participation roles are incomplete.",
        );
      }

      const actorId = request.pantryAuthContext!.user.id;
      const now = new Date().toISOString();
      const merged = validated.data;
      const income = merged.income ?? [];
      const expense = merged.expense ?? [];
      const incomeTotal = income.reduce((sum, item) => sum + item.amount, 0);
      const expenseTotal = expense.reduce((sum, item) => sum + item.amount, 0);
      const incomeBandSettings = await settings.readIncomeBands();
      const { householdMembers, ...personPatch } = request.body;
      const patch = {
        ...personPatch,
        ...(request.body.birthday === undefined ? {} : birthdayParts(request.body.birthday)),
        ...(request.body.income === undefined ? {} : { income: jsonb(request.body.income) }),
        ...(request.body.expense === undefined ? {} : { expense: jsonb(request.body.expense) }),
        ...(request.body.customFields === undefined
          ? {}
          : { customFields: jsonb(request.body.customFields) }),
        ...(request.body.income === undefined && householdMembers === undefined
          ? {}
          : {
              incomeTotal,
              incomeBand: jsonb(
                findIncomeBand(
                  incomeTotal,
                  merged.householdMembers.filter(({ active }) => active).length + 1,
                  incomeBandSettings,
                ),
              ),
            }),
        ...(request.body.expense === undefined ? {} : { expenseTotal }),
        updatedBy: actorId,
        updatedAt: now,
      };
      if (patch.roles?.includes("volunteer") && !hasOperationsAccess(request)) {
        return sendProblem(reply, 403, "Operations access is required to manage volunteer roles.");
      }
      const updated = await db.transaction().execute(async (transaction) => {
        const row = await transaction
          .updateTable("people")
          .set(patch)
          .where("id", "=", request.params.id)
          .returningAll()
          .executeTakeFirstOrThrow();
        if (householdMembers !== undefined) {
          await replaceHouseholdMembers(
            transaction,
            request.params.id,
            householdMembers,
            actorId,
            now,
          );
        }
        if (row.status !== "active" || !row.roles.includes("volunteer")) {
          await transaction
            .updateTable("volunteerBadges")
            .set({ revokedAt: now })
            .where("personId", "=", row.id)
            .where("revokedAt", "is", null)
            .execute();
        }
        return row;
      });
      return loadPerson(db, updated);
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
      return { person: person ? await loadPerson(db, person) : null };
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
        ...(request.body.income === undefined ? {} : { income: jsonb(request.body.income) }),
        ...(request.body.expense === undefined ? {} : { expense: jsonb(request.body.expense) }),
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
        ? { person: await loadPerson(db, person) }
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
      return { person: person ? await loadPerson(db, person) : null };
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
        return { person: await loadPerson(db, person) };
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

async function loadPerson(db: Persistence["db"], row: { id: string }) {
  const householdMembers = await db
    .selectFrom("householdMembers")
    .selectAll()
    .where("personId", "=", row.id)
    .orderBy("createdAt")
    .orderBy("id")
    .execute();
  return personSchema.parse(normalizePersonRow({ ...row, householdMembers }));
}

export async function getPersonById(
  db: Persistence["db"],
  id: string,
  canManageOperations: boolean,
) {
  const person = await db
    .selectFrom("people")
    .selectAll()
    .where("id", "=", id)
    .$if(!canManageOperations, (query) =>
      query.where(sql<boolean>`people.roles @> ARRAY['client']::text[]`),
    )
    .executeTakeFirst();
  return person ? loadPerson(db, person) : undefined;
}

async function loadPeople(db: Persistence["db"], rows: Array<{ id: string }>) {
  if (!rows.length) {
    return [];
  }
  const memberRows = await db
    .selectFrom("householdMembers")
    .selectAll()
    .where(
      "personId",
      "in",
      rows.map(({ id }) => id),
    )
    .orderBy("createdAt")
    .orderBy("id")
    .execute();
  const membersByPerson = new Map<string, typeof memberRows>();
  for (const member of memberRows) {
    const members = membersByPerson.get(member.personId) ?? [];
    members.push(member);
    membersByPerson.set(member.personId, members);
  }
  return rows.map((row) =>
    personSchema.parse(
      normalizePersonRow({ ...row, householdMembers: membersByPerson.get(row.id) ?? [] }),
    ),
  );
}

function normalizePersonRow(
  row: Record<string, unknown> & { householdMembers: Array<Record<string, unknown>> },
) {
  return {
    ...row,
    incomeTotal: Number(row.incomeTotal),
    expenseTotal: Number(row.expenseTotal),
    createdAt: toISOString(row.createdAt),
    updatedAt: toISOString(row.updatedAt),
    householdMembers: row.householdMembers.map((member) => ({
      ...member,
      createdAt: toISOString(member.createdAt),
      updatedAt: toISOString(member.updatedAt),
    })),
  };
}

function toISOString(value: unknown): string | null {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "string") {
    return new Date(value).toISOString();
  }
  return null;
}

async function replaceHouseholdMembers(
  transaction: Transaction<PersistenceDatabase>,
  personId: string,
  members: HouseholdMemberDetails[],
  actorId: string,
  now: string,
) {
  await transaction.deleteFrom("householdMembers").where("personId", "=", personId).execute();
  if (!members.length) {
    return;
  }
  await transaction
    .insertInto("householdMembers")
    .values(
      members.map((member) => ({
        ...member,
        id: randomUUID(),
        personId,
        createdBy: actorId,
        createdAt: now,
        updatedBy: actorId,
        updatedAt: now,
      })),
    )
    .execute();
}
