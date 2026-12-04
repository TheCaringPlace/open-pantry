import { randomUUID } from "node:crypto";
import {
  facilityDetailsSchema,
  facilityListResponseSchema,
  facilitySchema,
  DEFAULT_PAGE_SIZE,
  paginationQuerySchema,
  problemDetailsSchema,
  timeTrackerSetupCodeResponseSchema,
} from "@thecaringplace/open-pantry-contracts";
import { jsonb, type Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "../auth/auth.js";
import { z } from "zod";
import { operationsAccessPreHandler, resourceAccessPreHandler } from "../auth/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import {
  advancedFilterCondition,
  searchPattern,
} from "@thecaringplace/open-pantry-api-common/http/pagination.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import {
  setupTokenLifetimeSeconds,
  signTimeTrackerToken,
} from "@thecaringplace/open-pantry-api-common/time-tracking/tracker-token.js";
import type { SettingsStore } from "../settings/settings-store.js";

const facilityParams = z.object({ facilityId: z.string().min(1) }).strict();
const FACILITY_FILTER_FIELDS = new Set(Object.keys(facilitySchema.shape));

export function getFacilityById(db: Persistence["db"], id: string) {
  return db.selectFrom("facilities").selectAll().where("id", "=", id).executeTakeFirst();
}

export function registerFacilityRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const { pool, db } = persistence;
  const authorize = operationsAccessPreHandler(auth, pool, settings);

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
    async (request) => {
      const { cursor, search } = request.query;
      const pageSize = request.query.pageSize ?? DEFAULT_PAGE_SIZE;
      let query = db
        .selectFrom("facilities")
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
        query = query.where(advancedFilterCondition("facilities", filter, FACILITY_FILTER_FIELDS));
      }
      const rows = await query.execute();
      const items = rows.slice(0, pageSize);
      return {
        items,
        ...(rows.length > pageSize && items.length ? { cursor: items.at(-1)!.id } : {}),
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
      await db
        .insertInto("facilities")
        .values({ ...row, services: jsonb(row.services) })
        .execute();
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
      const facility = await db
        .selectFrom("facilities")
        .select("id")
        .where("id", "=", request.params.facilityId)
        .where("active", "=", true)
        .executeTakeFirst();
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
      preHandler: resourceAccessPreHandler(auth, pool, settings, "facility"),
    },
    async (request, reply) => {
      const row = await getFacilityById(db, request.params.facilityId);
      return row ?? sendProblem(reply, 404, "The facility was not found.");
    },
  );

  app.patch(
    "/facilities/:facilityId",
    {
      schema: {
        tags: ["facilities"],
        params: facilityParams,
        body: facilityDetailsSchema.partial(),
        response: { 200: facilitySchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const row = await db
        .updateTable("facilities")
        .set({
          ...request.body,
          ...(request.body.services === undefined
            ? {}
            : { services: jsonb(request.body.services) }),
          updatedBy: request.pantryAuthContext!.user.id,
          updatedAt: new Date().toISOString(),
        })
        .where("id", "=", request.params.facilityId)
        .returningAll()
        .executeTakeFirst();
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
        const result = await db
          .deleteFrom("facilities")
          .where("id", "=", request.params.facilityId)
          .executeTakeFirst();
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
