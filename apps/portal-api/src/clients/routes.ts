import { randomUUID } from "node:crypto";
import {
  clientCreateSchema,
  clientListQuerySchema,
  clientHouseholdSearchQuerySchema,
  clientHouseholdSearchResponseSchema,
  clientListResponseSchema,
  clientSchema,
  clientUpdateSchema,
  householdDetailsSchema,
  householdListResponseSchema,
  householdSchema,
  paginationQuerySchema,
  problemDetailsSchema,
  findIncomeBand,
  type Client,
} from "@thecaringplace/open-pantry-contracts";
import { jsonb, type Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "../auth/auth.js";
import { z } from "zod";
import { contentAccessPreHandler } from "../auth/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import {
  advancedFilterCondition,
  searchPattern,
} from "@thecaringplace/open-pantry-api-common/http/pagination.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { SettingsStore } from "../settings/settings-store.js";

const idParams = z.object({ id: z.string().min(1) }).strict();
const PAGE_SIZE = 50;
const DIRECTORY_SEARCH_SIZE = 8;
const CLIENT_FILTER_FIELDS = new Set(Object.keys(clientSchema.shape));
const HOUSEHOLD_FILTER_FIELDS = new Set(Object.keys(householdSchema.shape));

export function registerClientRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const { pool, db } = persistence;
  const authorize = contentAccessPreHandler(auth, pool, settings);

  app.get(
    "/directory-search",
    {
      schema: {
        tags: ["clients"],
        querystring: clientHouseholdSearchQuerySchema,
        response: { 200: clientHouseholdSearchResponseSchema },
      },
      preHandler: authorize,
    },
    async (request) => {
      const { search } = request.query;
      let clientsQuery = db
        .selectFrom("clients")
        .select(["id", "firstName", "middleName", "lastName"])
        .orderBy("lastName")
        .orderBy("firstName")
        .orderBy("id")
        .limit(DIRECTORY_SEARCH_SIZE + 1);
      for (const term of search.split(/\s+/)) {
        const pattern = searchPattern(term);
        clientsQuery = clientsQuery.where((eb) =>
          eb.or([
            eb("firstName", "ilike", pattern),
            eb("middleName", "ilike", pattern),
            eb("lastName", "ilike", pattern),
          ]),
        );
      }
      const householdsQuery = db
        .selectFrom("households")
        .select(["id", "displayName"])
        .where("displayName", "ilike", searchPattern(search))
        .orderBy("displayName")
        .orderBy("id")
        .limit(DIRECTORY_SEARCH_SIZE + 1);
      const [clientRows, householdRows] = await Promise.all([
        clientsQuery.execute(),
        householdsQuery.execute(),
      ]);
      return {
        clients: clientRows.slice(0, DIRECTORY_SEARCH_SIZE),
        households: householdRows.slice(0, DIRECTORY_SEARCH_SIZE),
        hasMoreClients: clientRows.length > DIRECTORY_SEARCH_SIZE,
        hasMoreHouseholds: householdRows.length > DIRECTORY_SEARCH_SIZE,
      };
    },
  );

  app.get(
    "/clients",
    {
      schema: {
        tags: ["clients"],
        querystring: clientListQuerySchema,
        response: { 200: clientListResponseSchema },
      },
      preHandler: authorize,
    },
    async (request, _reply) => {
      const { cursor, householdId, search } = request.query;
      let query = db
        .selectFrom("clients")
        .innerJoin("households", "households.id", "clients.householdId")
        .selectAll("clients")
        .select("households.displayName as householdName")
        .orderBy("clients.id")
        .limit(PAGE_SIZE + 1);
      if (cursor) {
        query = query.where("clients.id", ">", cursor);
      }
      if (householdId) {
        query = query.where("clients.householdId", "=", householdId);
      }
      if (search) {
        const pattern = searchPattern(search);
        query = query.where((eb) =>
          eb.or([
            eb("clients.firstName", "ilike", pattern),
            eb("clients.middleName", "ilike", pattern),
            eb("clients.lastName", "ilike", pattern),
            eb("clients.legacyId", "ilike", pattern),
          ]),
        );
      }
      for (const filter of request.query.filters ?? []) {
        query = query.where(advancedFilterCondition("clients", filter, CLIENT_FILTER_FIELDS));
      }
      const rows = await query.execute();
      const page = rows.slice(0, PAGE_SIZE);
      return {
        items: page,
        ...(rows.length > PAGE_SIZE && page.length ? { cursor: page.at(-1)!.id } : {}),
      };
    },
  );

  app.post(
    "/clients",
    {
      schema: {
        tags: ["clients"],
        body: clientCreateSchema,
        response: { 201: clientSchema, 400: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const actorId = request.pantryAuthContext!.user.id;
      const now = new Date().toISOString();
      const input = request.body;
      const incomeBandSettings = await settings.readIncomeBands();
      const client = await db.transaction().execute(async (transaction) => {
        const householdId = "householdId" in input ? input.householdId : randomUUID();
        if (!("householdId" in input)) {
          const income = input.household.income;
          const expense = input.household.expense;
          const incomeTotal = income.reduce((sum, item) => sum + item.amount, 0);
          const expenseTotal = expense.reduce((sum, item) => sum + item.amount, 0);
          await transaction
            .insertInto("households")
            .values({
              ...input.household,
              income: jsonb(input.household.income),
              expense: jsonb(input.household.expense),
              customFields: jsonb(input.household.customFields),
              id: householdId,
              incomeTotal,
              expenseTotal,
              incomeBand: findIncomeBand(
                incomeTotal,
                input.household.totalIndividuals,
                incomeBandSettings,
              ),
              createdBy: actorId,
              createdAt: now,
              updatedBy: actorId,
              updatedAt: now,
            })
            .execute();
        }
        const values = {
          householdId,
          id: randomUUID(),
          createdBy: actorId,
          createdAt: now,
          updatedBy: actorId,
          updatedAt: now,
          customFields: input.customFields ?? {},
        };
        let row: Client;
        if ("household" in input) {
          const { household: _household, ...clientDetails } = input;
          row = { ...clientDetails, ...values };
        } else {
          row = { ...input, ...values };
        }
        await transaction.insertInto("clients").values(row).execute();
        return row;
      });
      return reply.code(201).send(client);
    },
  );

  app.get(
    "/clients/:id",
    {
      schema: {
        tags: ["clients"],
        params: idParams,
        response: { 200: clientSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const row = await db
        .selectFrom("clients")
        .selectAll()
        .where("id", "=", request.params.id)
        .executeTakeFirst();
      return row ? row : sendProblem(reply, 404, "The requested client was not found.");
    },
  );

  app.patch(
    "/clients/:id",
    {
      schema: {
        tags: ["clients"],
        params: idParams,
        body: clientUpdateSchema,
        response: { 200: clientSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const id = request.params.id;
      const current = await db
        .selectFrom("clients")
        .selectAll()
        .where("id", "=", id)
        .executeTakeFirst();
      if (!current) {
        return sendProblem(reply, 404, "The requested client was not found.");
      }
      const updated = await db
        .updateTable("clients")
        .set({
          ...request.body,
          updatedBy: request.pantryAuthContext!.user.id,
          updatedAt: new Date().toISOString(),
        })
        .where("id", "=", id)
        .returningAll()
        .executeTakeFirstOrThrow();
      return updated;
    },
  );

  app.delete(
    "/clients/:id",
    {
      schema: {
        tags: ["clients"],
        params: idParams,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const result = await db
        .deleteFrom("clients")
        .where("id", "=", request.params.id)
        .executeTakeFirst();
      return Number(result.numDeletedRows)
        ? reply.code(204).send(null)
        : sendProblem(reply, 404, "The requested client was not found.");
    },
  );

  app.get(
    "/households",
    {
      schema: {
        tags: ["clients"],
        querystring: paginationQuerySchema,
        response: { 200: householdListResponseSchema },
      },
      preHandler: authorize,
    },
    async (request, _reply) => {
      const { cursor, search } = request.query;
      let query = db
        .selectFrom("households")
        .selectAll()
        .orderBy("id")
        .limit(PAGE_SIZE + 1);
      if (cursor) {
        query = query.where("id", ">", cursor);
      }
      if (search) {
        query = query.where("displayName", "ilike", searchPattern(search));
      }
      for (const filter of request.query.filters ?? []) {
        query = query.where(advancedFilterCondition("households", filter, HOUSEHOLD_FILTER_FIELDS));
      }
      const rows = await query.execute();
      const page = rows.slice(0, PAGE_SIZE);
      return {
        items: page,
        ...(rows.length > PAGE_SIZE && page.length ? { cursor: page.at(-1)!.id } : {}),
      };
    },
  );

  app.post(
    "/households",
    {
      schema: {
        tags: ["clients"],
        body: householdDetailsSchema,
        response: { 201: householdSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const actor = request.pantryAuthContext!.user.id;
      const input = request.body;
      const now = new Date().toISOString();
      const income = input.income;
      const expense = input.expense;
      const incomeTotal = income.reduce((sum, item) => sum + item.amount, 0);
      const expenseTotal = expense.reduce((sum, item) => sum + item.amount, 0);
      const incomeBandSettings = await settings.readIncomeBands();
      const row = {
        ...input,
        id: randomUUID(),
        incomeTotal,
        expenseTotal,
        incomeBand: findIncomeBand(incomeTotal, input.totalIndividuals, incomeBandSettings),
        createdBy: actor,
        createdAt: now,
        updatedBy: actor,
        updatedAt: now,
      };
      await db
        .insertInto("households")
        .values({
          ...row,
          income: jsonb(input.income),
          expense: jsonb(input.expense),
          customFields: jsonb(input.customFields),
        })
        .execute();
      return reply.code(201).send(row);
    },
  );

  app.get(
    "/households/:id",
    {
      schema: {
        tags: ["clients"],
        params: idParams,
        response: { 200: householdSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const row = await db
        .selectFrom("households")
        .selectAll()
        .where("id", "=", request.params.id)
        .executeTakeFirst();
      return row ?? sendProblem(reply, 404, "The requested household was not found.");
    },
  );

  app.patch(
    "/households/:id",
    {
      schema: {
        tags: ["clients"],
        params: idParams,
        body: householdDetailsSchema.partial(),
        response: { 200: householdSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const id = request.params.id;
      const existing = await db
        .selectFrom("households")
        .selectAll()
        .where("id", "=", id)
        .executeTakeFirst();
      if (!existing) {
        return sendProblem(reply, 404, "The requested household was not found.");
      }
      const incomeBandSettings = await settings.readIncomeBands();
      const income = request.body.income ?? existing.income;
      const expense = request.body.expense ?? existing.expense;
      const incomeTotal = income.reduce((sum, item) => sum + item.amount, 0);
      const expenseTotal = expense.reduce((sum, item) => sum + item.amount, 0);
      const row = await db
        .updateTable("households")
        .set({
          ...request.body,
          ...(request.body.income ? { income: jsonb(request.body.income) } : {}),
          ...(request.body.expense ? { expense: jsonb(request.body.expense) } : {}),
          ...(request.body.customFields ? { customFields: jsonb(request.body.customFields) } : {}),
          incomeTotal,
          expenseTotal,
          incomeBand: findIncomeBand(
            incomeTotal,
            request.body.totalIndividuals ?? existing.totalIndividuals,
            incomeBandSettings,
          ),
          updatedBy: request.pantryAuthContext!.user.id,
          updatedAt: new Date().toISOString(),
        })
        .where("id", "=", id)
        .returningAll()
        .executeTakeFirstOrThrow();
      return row;
    },
  );

  app.delete(
    "/households/:id",
    {
      schema: {
        tags: ["clients"],
        params: idParams,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const result = await db
        .deleteFrom("households")
        .where("id", "=", request.params.id)
        .executeTakeFirst();
      return Number(result.numDeletedRows)
        ? reply.code(204).send(null)
        : sendProblem(reply, 404, "The requested household was not found.");
    },
  );
}
