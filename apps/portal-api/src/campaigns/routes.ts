import { requirePantryAuthContext } from "../auth/auth-context.js";
import {
  campaignDetailsSchema,
  campaignUpdateSchema,
  campaignListResponseSchema,
  campaignSchema,
  DEFAULT_PAGE_SIZE,
  paginationQuerySchema,
  problemDetailsSchema,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import { fundraisingAccessPreHandler } from "../auth/routes.js";
import type { SettingsStore } from "../settings/settings-store.js";
import { createAuditedRecord } from "../shared/audited-record.js";
import { z } from "zod";

const campaignParams = z.object({ campaignId: z.string().min(1) });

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
  const authorize = fundraisingAccessPreHandler(auth, persistence, settings);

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
      const rows = await persistence.campaignRepository.list({ cursor, search, pageSize });
      const items = rows.slice(0, pageSize);
      const lastItem = items.at(-1);
      return {
        items: items.map(normalizeCampaignDates),
        ...(rows.length > pageSize && lastItem ? { cursor: lastItem.id } : {}),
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
      const actor = requirePantryAuthContext(request).user.id;
      const row = createAuditedRecord(request.body, actor);
      await persistence.campaignRepository.create(row);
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
      const row = await persistence.campaignRepository.getById(request.params.campaignId);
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
        body: campaignUpdateSchema,
        response: { 200: campaignSchema, 400: problemDetailsSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const current = await persistence.campaignRepository.getById(request.params.campaignId);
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
      const row = await persistence.campaignRepository.update(request.params.campaignId, {
        ...request.body,
        updatedBy: requirePantryAuthContext(request).user.id,
        updatedAt: new Date().toISOString(),
      });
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
      const result = await persistence.campaignRepository.delete(request.params.campaignId);
      return Number(result.numDeletedRows)
        ? reply.code(204).send(null)
        : sendProblem(reply, 404, "The campaign was not found.");
    },
  );
}
