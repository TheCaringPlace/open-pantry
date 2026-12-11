import { requirePantryAuthContext } from "../auth/auth-context.js";
import {
  facilityDetailsSchema,
  facilityUpdateSchema,
  facilityListResponseSchema,
  facilitySchema,
  DEFAULT_PAGE_SIZE,
  paginationQuerySchema,
  problemDetailsSchema,
  timeTrackerSetupCodeResponseSchema,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "../auth/auth.js";
import { z } from "zod";
import { operationsAccessPreHandler, resourceAccessPreHandler } from "../auth/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import { decodePaginationCursor, encodePaginationCursor } from "../shared/pagination-cursor.js";
import {
  setupTokenLifetimeSeconds,
  signTimeTrackerToken,
} from "@thecaringplace/open-pantry-api-common/time-tracking/tracker-token.js";
import type { SettingsStore } from "../settings/settings-store.js";
import { createAuditedRecord } from "../shared/audited-record.js";

const facilityParams = z.object({ facilityId: z.string().min(1) }).strict();
export function registerFacilityRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const authorize = operationsAccessPreHandler(auth, persistence, settings);

  app.get(
    "/facilities",
    {
      schema: {
        tags: ["facilities"],
        querystring: paginationQuerySchema,
        response: { 200: facilityListResponseSchema },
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
      const cursor = encodedCursor ? decodePaginationCursor(encodedCursor, sorting) : null;
      if (encodedCursor && !cursor) {
        return sendProblem(reply, 400, "The facility cursor is invalid.");
      }
      const pageSize = request.query.pageSize ?? DEFAULT_PAGE_SIZE;
      const rows = await persistence.facilityRepository.list({
        cursor,
        search,
        pageSize,
        filters: request.query.filters,
        ...sorting,
      });
      const items = rows.slice(0, pageSize);
      const lastItem = items.at(-1);
      return {
        items,
        ...(rows.length > pageSize && lastItem
          ? {
              cursor: encodePaginationCursor({
                id: lastItem.id,
                sortValue: lastItem.sortValue === null ? null : String(lastItem.sortValue),
                ...sorting,
              }),
            }
          : {}),
      };
    },
  );

  app.post(
    "/facilities",
    {
      schema: {
        tags: ["facilities"],
        body: facilityDetailsSchema,
        response: {
          201: facilitySchema,
          400: problemDetailsSchema,
        },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const actor = requirePantryAuthContext(request).user.id;
      const row = createAuditedRecord(request.body, actor);
      await persistence.facilityRepository.create(row);
      return reply.code(201).send(row);
    },
  );

  app.post(
    "/facilities/:facilityId/time-tracker-code",
    {
      schema: {
        tags: ["facilities"],
        params: facilityParams,
        response: { 200: timeTrackerSetupCodeResponseSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const facility = await persistence.facilityRepository.getActiveById(
        request.params.facilityId,
      );
      if (!facility) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          404,
          "The active facility was not found.",
        );
      }

      const setupCode = signTimeTrackerToken(
        { purpose: "setup", facilityId: facility.id },
        setupTokenLifetimeSeconds,
      );
      return reply.header("cache-control", "no-store").send({ setupCode });
    },
  );

  app.get(
    "/facilities/:facilityId",
    {
      schema: {
        tags: ["facilities"],
        params: facilityParams,
        response: { 200: facilitySchema, 404: problemDetailsSchema },
      },
      preHandler: resourceAccessPreHandler(auth, persistence, settings, "facility"),
    },
    async (request, reply) => {
      const row = await persistence.facilityRepository.getById(request.params.facilityId);
      return row ?? sendProblem(reply, 404, "The facility was not found.");
    },
  );

  app.patch(
    "/facilities/:facilityId",
    {
      schema: {
        tags: ["facilities"],
        params: facilityParams,
        body: facilityUpdateSchema,
        response: { 200: facilitySchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const row = await persistence.facilityRepository.update(request.params.facilityId, {
        ...request.body,
        updatedBy: requirePantryAuthContext(request).user.id,
        updatedAt: new Date().toISOString(),
      });
      return row ?? sendProblem(reply, 404, "The facility was not found.");
    },
  );

  app.delete(
    "/facilities/:facilityId",
    {
      schema: {
        tags: ["facilities"],
        params: facilityParams,
        response: {
          204: z.null(),
          404: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      try {
        const result = await persistence.facilityRepository.delete(request.params.facilityId);
        return Number(result.numDeletedRows)
          ? reply.code(204).send(null)
          : sendProblem(reply, 404, "The facility was not found.");
      } catch (error) {
        if (error instanceof Error && "code" in error && error.code === "23503") {
          return sendProblem(reply, 409, "The facility is still referenced by existing records.");
        }
        throw error;
      }
    },
  );
}
