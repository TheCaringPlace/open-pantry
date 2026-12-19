import { requirePantryAuthContext } from "../auth/auth-context.js";
import {
  DEFAULT_PAGE_SIZE,
  paginationQuerySchema,
  problemDetailsSchema,
  serviceCategoryListResponseSchema,
  serviceCategoryCreateSchema,
  serviceCategorySchema,
  serviceCategoryUpdateSchema,
  serviceDefinitionListResponseSchema,
  serviceDefinitionFieldsSchema,
  serviceDefinitionSchema,
  serviceDefinitionUpdateSchema,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import { z } from "zod";
import { operationsAccessPreHandler, resourceAccessPreHandler } from "../auth/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { SettingsStore } from "../settings/settings-store.js";
import { createAuditedRecord } from "../shared/audited-record.js";
import {
  decodePaginationCursor,
  nextPaginationCursor,
  paginationSorting,
} from "../shared/pagination-cursor.js";

const idParams = z.object({ id: z.string().min(1) });

export function registerServiceDefinitionRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const authorize = operationsAccessPreHandler(auth, persistence, settings);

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
    async (request, reply) => {
      const { cursor: encodedCursor, search } = request.query;
      const sorting = paginationSorting(request.query, {
        sortBy: "name",
        sortDirection: "asc",
        sortType: "text",
      });
      const decodedCursor = encodedCursor ? decodePaginationCursor(encodedCursor, sorting) : null;
      if (encodedCursor && !decodedCursor) {
        return sendProblem(reply, 400, "The service type cursor is invalid.");
      }
      const pageSize = request.query.pageSize ?? DEFAULT_PAGE_SIZE;
      const rows = await persistence.serviceDefinitionRepository.list({
        cursor: decodedCursor,
        search,
        pageSize,
        filters: request.query.filters,
        ...sorting,
      });
      const items = rows.slice(0, pageSize);
      const nextCursor = nextPaginationCursor(rows, pageSize, sorting);
      return {
        items,
        ...(nextCursor ? { cursor: nextCursor } : {}),
      };
    },
  );

  app.post(
    "/services",
    {
      schema: {
        tags: ["services"],
        body: serviceDefinitionFieldsSchema,
        response: {
          201: serviceDefinitionSchema,
          400: problemDetailsSchema,
        },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const actor = requirePantryAuthContext(request).user.id;
      const row = createAuditedRecord(request.body, actor);
      await persistence.serviceDefinitionRepository.create(row);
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
      preHandler: resourceAccessPreHandler(auth, persistence, settings, "service"),
    },
    async (request, reply) => {
      const row = await persistence.serviceDefinitionRepository.getById(request.params.id);
      return row ?? sendProblem(reply, 404, "The requested service was not found.");
    },
  );

  app.patch(
    "/services/:id",
    {
      schema: {
        tags: ["services"],
        params: idParams,
        body: serviceDefinitionUpdateSchema,
        response: {
          200: serviceDefinitionSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const row = await persistence.serviceDefinitionRepository.update(request.params.id, {
        ...request.body,
        updatedBy: requirePantryAuthContext(request).user.id,
        updatedAt: new Date().toISOString(),
      });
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
      const result = await persistence.serviceDefinitionRepository.delete(request.params.id);
      return Number(result.numDeletedRows)
        ? reply.code(204).send(null)
        : sendProblem(reply, 404, "The requested service was not found.");
    },
  );

  app.get(
    "/services/categories",
    {
      schema: {
        tags: ["services"],
        querystring: paginationQuerySchema,
        response: { 200: serviceCategoryListResponseSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const { cursor: encodedCursor, search } = request.query;
      const sorting = {
        sortBy: request.query.sortBy ?? "name",
        sortDirection: request.query.sortDirection ?? "asc",
        sortType: request.query.sortType ?? "text",
      } as const;
      const decodedCursor = encodedCursor ? decodePaginationCursor(encodedCursor, sorting) : null;
      if (encodedCursor && !decodedCursor) {
        return sendProblem(reply, 400, "The service category cursor is invalid.");
      }
      const pageSize = request.query.pageSize ?? DEFAULT_PAGE_SIZE;
      const rows = await persistence.serviceCategoryRepository.list({
        cursor: decodedCursor,
        search,
        pageSize,
        filters: request.query.filters,
        ...sorting,
      });
      const items = rows.slice(0, pageSize).map((row) => serviceCategorySchema.parse(row));
      const nextCursor = nextPaginationCursor(rows, pageSize, sorting);
      return {
        items,
        ...(nextCursor ? { cursor: nextCursor } : {}),
      };
    },
  );

  app.post(
    "/services/categories",
    {
      schema: {
        tags: ["services"],
        body: serviceCategoryCreateSchema,
        response: { 201: serviceCategorySchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const actor = requirePantryAuthContext(request).user.id;
      const row = createAuditedRecord(request.body, actor);
      await persistence.serviceCategoryRepository.create(row);
      return reply.code(201).send(row);
    },
  );

  app.patch(
    "/services/categories/:id",
    {
      schema: {
        tags: ["services"],
        params: idParams,
        body: serviceCategoryUpdateSchema,
        response: {
          200: serviceCategorySchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const row = await persistence.serviceCategoryRepository.update(request.params.id, {
        ...request.body,
        updatedBy: requirePantryAuthContext(request).user.id,
        updatedAt: new Date().toISOString(),
      });
      return row
        ? serviceCategorySchema.parse(row)
        : sendProblem(reply, 404, "The requested service category was not found.");
    },
  );

  app.delete(
    "/services/categories/:id",
    {
      schema: {
        tags: ["services"],
        params: idParams,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const result = await persistence.serviceCategoryRepository.delete(request.params.id);
      return Number(result.numDeletedRows)
        ? reply.code(204).send(null)
        : sendProblem(reply, 404, "The requested service category was not found.");
    },
  );
}
