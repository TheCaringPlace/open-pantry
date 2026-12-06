import { randomUUID } from "node:crypto";
import {
  campaignDetailsSchema,
  campaignFieldsSchema,
  campaignListResponseSchema,
  campaignSchema,
  DEFAULT_PAGE_SIZE,
  paginationQuerySchema,
  problemDetailsSchema,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { searchPattern } from "@thecaringplace/open-pantry-api-common/http/pagination.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { PantryAuth } from "../auth/auth.js";
import { fundraisingAccessPreHandler } from "../auth/routes.js";
import type { SettingsStore } from "../settings/settings-store.js";
import { z } from "zod";

const campaignParams = z.object({ campaignId: z.string().min(1) }).strict();

function normalizeCampaignDates<
  T extends {
    startDate: string | Date | null;
    endDate: string | Date | null;
    createdAt: string | Date;
    updatedAt: string | Date;
  },
>(
  campaign: T,
): Omit<T, "startDate" | "endDate" | "createdAt" | "updatedAt"> & {
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
} {
  return {
    ...campaign,
    startDate:
      campaign.startDate instanceof Date
        ? campaign.startDate.toISOString().slice(0, 10)
        : campaign.startDate,
    endDate:
      campaign.endDate instanceof Date
        ? campaign.endDate.toISOString().slice(0, 10)
        : campaign.endDate,
    createdAt:
      campaign.createdAt instanceof Date ? campaign.createdAt.toISOString() : campaign.createdAt,
    updatedAt:
      campaign.updatedAt instanceof Date ? campaign.updatedAt.toISOString() : campaign.updatedAt,
  };
}

export function registerCampaignRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const { pool, db } = persistence;
  const authorize = fundraisingAccessPreHandler(auth, pool, settings);

  app.get(
    "/campaigns",
    {
      schema: {
        tags: ["campaigns"],
        querystring: paginationQuerySchema,
        response: { 200: campaignListResponseSchema },
      },
      preHandler: authorize,
    },
    async (request) => {
      const { cursor, search } = request.query;
      const pageSize = request.query.pageSize ?? DEFAULT_PAGE_SIZE;
      let query = db
        .selectFrom("campaigns")
        .selectAll()
        .orderBy("id")
        .limit(pageSize + 1);
      if (cursor) {
        query = query.where("id", ">", cursor);
      }
      if (search) {
        query = query.where("name", "ilike", searchPattern(search));
      }
      const rows = await query.execute();
      const items = rows.slice(0, pageSize);
      return {
        items: items.map(normalizeCampaignDates),
        ...(rows.length > pageSize && items.length ? { cursor: items.at(-1)!.id } : {}),
      };
    },
  );

  app.post(
    "/campaigns",
    {
      schema: {
        tags: ["campaigns"],
        body: campaignDetailsSchema,
        response: { 201: campaignSchema, 400: problemDetailsSchema },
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
      await db.insertInto("campaigns").values(row).execute();
      return reply.code(201).send(row);
    },
  );

  app.get(
    "/campaigns/:campaignId",
    {
      schema: {
        tags: ["campaigns"],
        params: campaignParams,
        response: { 200: campaignSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const row = await db
        .selectFrom("campaigns")
        .selectAll()
        .where("id", "=", request.params.campaignId)
        .executeTakeFirst();
      return row
        ? normalizeCampaignDates(row)
        : sendProblem(reply, 404, "The campaign was not found.");
    },
  );

  app.patch(
    "/campaigns/:campaignId",
    {
      schema: {
        tags: ["campaigns"],
        params: campaignParams,
        body: campaignFieldsSchema.partial(),
        response: { 200: campaignSchema, 400: problemDetailsSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const current = await db
        .selectFrom("campaigns")
        .selectAll()
        .where("id", "=", request.params.campaignId)
        .executeTakeFirst();
      if (!current) {
        return sendProblem(reply, 404, "The campaign was not found.");
      }
      const parsed = campaignDetailsSchema.safeParse({
        ...normalizeCampaignDates(current),
        ...request.body,
      });
      if (!parsed.success) {
        return sendProblem(
          reply,
          400,
          parsed.error.issues[0]?.message ?? "Invalid campaign details.",
        );
      }
      const row = await db
        .updateTable("campaigns")
        .set({
          ...request.body,
          updatedBy: request.pantryAuthContext!.user.id,
          updatedAt: new Date().toISOString(),
        })
        .where("id", "=", request.params.campaignId)
        .returningAll()
        .executeTakeFirst();
      return row
        ? normalizeCampaignDates(row)
        : sendProblem(reply, 404, "The campaign was not found.");
    },
  );

  app.delete(
    "/campaigns/:campaignId",
    {
      schema: {
        tags: ["campaigns"],
        params: campaignParams,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const result = await db
        .deleteFrom("campaigns")
        .where("id", "=", request.params.campaignId)
        .executeTakeFirst();
      return Number(result.numDeletedRows)
        ? reply.code(204).send(null)
        : sendProblem(reply, 404, "The campaign was not found.");
    },
  );
}
