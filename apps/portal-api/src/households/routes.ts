import { randomUUID } from "node:crypto";
import {
  findIncomeBand,
  householdDetailsSchema,
  householdListResponseSchema,
  householdSchema,
  paginationQuerySchema,
  problemDetailsSchema,
} from "@thecaringplace/open-pantry-contracts";
import { jsonb, type Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import {
  advancedFilterCondition,
  searchPattern,
} from "@thecaringplace/open-pantry-api-common/http/pagination.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import { z } from "zod";
import type { PantryAuth } from "../auth/auth.js";
import { contentAccessPreHandler } from "../auth/routes.js";
import type { SettingsStore } from "../settings/settings-store.js";

const PAGE_SIZE = 50;
const idParams = z.object({ id: z.string().min(1) }).strict();
const HOUSEHOLD_FILTER_FIELDS = new Set(Object.keys(householdSchema.shape));

export function registerHouseholdRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const { db, pool } = persistence;
  const authorize = contentAccessPreHandler(auth, pool, settings);

  app.get(
    "/households",
    {
      schema: {
        tags: ["households"],
        querystring: paginationQuerySchema,
        response: { 200: householdListResponseSchema },
      },
      preHandler: authorize,
    },
    async (request) => {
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
      const items = rows.slice(0, PAGE_SIZE);
      return {
        items,
        ...(rows.length > PAGE_SIZE && items.length ? { cursor: items.at(-1)!.id } : {}),
      };
    },
  );

  app.post(
    "/households",
    {
      schema: {
        tags: ["households"],
        body: householdDetailsSchema,
        response: { 201: householdSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const actor = request.pantryAuthContext!.user.id;
      const input = request.body;
      const now = new Date().toISOString();
      const incomeTotal = input.income.reduce((sum, item) => sum + item.amount, 0);
      const expenseTotal = input.expense.reduce((sum, item) => sum + item.amount, 0);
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
        tags: ["households"],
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
        tags: ["households"],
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
      return db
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
    },
  );

  app.delete(
    "/households/:id",
    {
      schema: {
        tags: ["households"],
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
