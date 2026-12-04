import { randomUUID } from "node:crypto";
import {
  DEFAULT_PAGE_SIZE,
  paginationQuerySchema,
  problemDetailsSchema,
  serviceCategoryListResponseSchema,
  serviceCategorySchema,
  serviceDefinitionListResponseSchema,
  serviceDefinitionSchema,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "../auth/auth.js";
import { z } from "zod";
import { operationsAccessPreHandler, resourceAccessPreHandler } from "../auth/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import {
  advancedFilterCondition,
  searchPattern,
} from "@thecaringplace/open-pantry-api-common/http/pagination.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { SettingsStore } from "../settings/settings-store.js";

const idParams = z.object({ id: z.string().min(1) }).strict();
const SERVICE_FILTER_FIELDS = new Set(Object.keys(serviceDefinitionSchema.shape));
const SERVICE_CATEGORY_FILTER_FIELDS = new Set(Object.keys(serviceCategorySchema.shape));

export const getServiceDefinitionById = (db: Persistence["db"], id: string) =>
  db.selectFrom("serviceDefinitions").selectAll().where("id", "=", id).executeTakeFirst();

export const getServiceCategoryById = (db: Persistence["db"], id: string) =>
  db.selectFrom("serviceCategories").selectAll().where("id", "=", id).executeTakeFirst();

export function registerServiceDefinitionRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const { pool, db } = persistence;
  const authorize = operationsAccessPreHandler(auth, pool, settings);

  app.get(
    "/services",
    {
      schema: {
        tags: ["services"],
        querystring: paginationQuerySchema,
        response: { 200: serviceDefinitionListResponseSchema },
      },
      preHandler: authorize,
    },
    async (request) => {
      const { cursor, search } = request.query;
      const pageSize = request.query.pageSize ?? DEFAULT_PAGE_SIZE;
      let query = db
        .selectFrom("serviceDefinitions")
        .selectAll()
        .orderBy("id")
        .limit(pageSize + 1);
      if (cursor) {
        query = query.where("id", ">", cursor);
      }
      if (search) {
        query = query.where("name", "ilike", searchPattern(search));
      }
      for (const filter of request.query.filters ?? []) {
        query = query.where(
          advancedFilterCondition("serviceDefinitions", filter, SERVICE_FILTER_FIELDS),
        );
      }
      const rows = await query.execute();
      return {
        items: rows.slice(0, pageSize),
        ...(rows.length > pageSize ? { cursor: rows[pageSize - 1]!.id } : {}),
      };
    },
  );

  app.post(
    "/services",
    {
      schema: {
        tags: ["services"],
        body: serviceDefinitionSchema.omit({
          id: true,
          createdAt: true,
          createdBy: true,
          updatedAt: true,
          updatedBy: true,
        }),
        response: {
          201: serviceDefinitionSchema,
          400: problemDetailsSchema,
        },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const actor = request.pantryAuthContext!.user.id;
      const now = new Date().toISOString();
      const row = {
        ...request.body,
        id: randomUUID(),
        createdBy: actor,
        createdAt: now,
        updatedBy: actor,
        updatedAt: now,
      };
      await db.insertInto("serviceDefinitions").values(row).execute();
      return reply.code(201).send(row);
    },
  );

  app.get(
    "/services/:id",
    {
      schema: {
        tags: ["services"],
        params: idParams,
        response: {
          200: serviceDefinitionSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: resourceAccessPreHandler(auth, pool, settings, "service"),
    },
    async (request, reply) => {
      const row = await getServiceDefinitionById(db, request.params.id);
      return row ?? sendProblem(reply, 404, "The requested service was not found.");
    },
  );

  app.patch(
    "/services/:id",
    {
      schema: {
        tags: ["services"],
        params: idParams,
        body: serviceDefinitionSchema
          .omit({ id: true, createdAt: true, createdBy: true, updatedAt: true, updatedBy: true })
          .partial(),
        response: {
          200: serviceDefinitionSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const row = await db
        .updateTable("serviceDefinitions")
        .set({
          ...request.body,
          updatedBy: request.pantryAuthContext!.user.id,
          updatedAt: new Date().toISOString(),
        })
        .where("id", "=", request.params.id)
        .returningAll()
        .executeTakeFirst();
      return row ?? sendProblem(reply, 404, "The requested service was not found.");
    },
  );

  app.delete(
    "/services/:id",
    {
      schema: {
        tags: ["services"],
        params: idParams,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const result = await db
        .deleteFrom("serviceDefinitions")
        .where("id", "=", request.params.id)
        .executeTakeFirst();
      return Number(result.numDeletedRows)
        ? reply.code(204).send(null)
        : sendProblem(reply, 404, "The requested service was not found.");
    },
  );

  app.get(
    "/service-categories",
    {
      schema: {
        tags: ["services"],
        querystring: paginationQuerySchema,
        response: { 200: serviceCategoryListResponseSchema },
      },
      preHandler: authorize,
    },
    async (request) => {
      const { cursor, search } = request.query;
      const pageSize = request.query.pageSize ?? DEFAULT_PAGE_SIZE;
      let query = db
        .selectFrom("serviceCategories")
        .selectAll()
        .orderBy("id")
        .limit(pageSize + 1);
      if (cursor) {
        query = query.where("id", ">", cursor);
      }
      if (search) {
        query = query.where("name", "ilike", searchPattern(search));
      }
      for (const filter of request.query.filters ?? []) {
        query = query.where(
          advancedFilterCondition("serviceCategories", filter, SERVICE_CATEGORY_FILTER_FIELDS),
        );
      }
      const rows = await query.execute();
      return {
        items: rows.slice(0, pageSize).map((row) => serviceCategorySchema.parse(row)),
        ...(rows.length > pageSize ? { cursor: rows[pageSize - 1]!.id } : {}),
      };
    },
  );

  app.post(
    "/service-categories",
    {
      schema: {
        tags: ["services"],
        body: serviceCategorySchema.omit({
          id: true,
          createdAt: true,
          createdBy: true,
          updatedAt: true,
          updatedBy: true,
        }),
        response: { 201: serviceCategorySchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const actor = request.pantryAuthContext!.user.id;
      const now = new Date().toISOString();
      const row = {
        ...request.body,
        id: randomUUID(),
        createdBy: actor,
        createdAt: now,
        updatedBy: actor,
        updatedAt: now,
      };
      await db.insertInto("serviceCategories").values(row).execute();
      return reply.code(201).send(row);
    },
  );

  app.patch(
    "/service-categories/:id",
    {
      schema: {
        tags: ["services"],
        params: idParams,
        body: serviceCategorySchema
          .omit({ id: true, createdAt: true, createdBy: true, updatedAt: true, updatedBy: true })
          .partial(),
        response: {
          200: serviceCategorySchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const row = await db
        .updateTable("serviceCategories")
        .set({
          ...request.body,
          updatedBy: request.pantryAuthContext!.user.id,
          updatedAt: new Date().toISOString(),
        })
        .where("id", "=", request.params.id)
        .returningAll()
        .executeTakeFirst();
      return row
        ? serviceCategorySchema.parse(row)
        : sendProblem(reply, 404, "The requested service category was not found.");
    },
  );

  app.delete(
    "/service-categories/:id",
    {
      schema: {
        tags: ["services"],
        params: idParams,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const result = await db
        .deleteFrom("serviceCategories")
        .where("id", "=", request.params.id)
        .executeTakeFirst();
      return Number(result.numDeletedRows)
        ? reply.code(204).send(null)
        : sendProblem(reply, 404, "The requested service category was not found.");
    },
  );
}
