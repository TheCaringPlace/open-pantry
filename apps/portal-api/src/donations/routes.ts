import { requirePantryAuthContext } from "../auth/auth-context.js";
import {
  DEFAULT_PAGE_SIZE,
  donationFieldsSchema,
  donationListResponseSchema,
  donationSchema,
  donationUpdateSchema,
  paginationQuerySchema,
  problemDetailsSchema,
  resolveForms,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import { z } from "zod";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import { fundraisingAccessPreHandler } from "../auth/routes.js";
import type { SettingsStore } from "../settings/settings-store.js";
import { createAuditedRecord } from "../shared/audited-record.js";

const donationParams = z.object({ donationId: z.string().min(1) });
const donationListQuerySchema = paginationQuerySchema.extend({
  campaignId: z.string().min(1).optional(),
  personId: z.string().min(1).optional(),
});

function normalizeDate(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

function normalizeTimestamp(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value;
}

function normalizeDonation<
  T extends {
    date: string | Date;
    amount: number | string;
    createdAt: string | Date;
    updatedAt: string | Date;
  },
>(
  donation: T,
): Omit<T, "date" | "amount" | "createdAt" | "updatedAt"> & {
  date: string;
  amount: number;
  createdAt: string;
  updatedAt: string;
} {
  return {
    ...donation,
    date: normalizeDate(donation.date),
    amount: Number(donation.amount),
    createdAt: normalizeTimestamp(donation.createdAt),
    updatedAt: normalizeTimestamp(donation.updatedAt),
  };
}

async function getDonationTypeOptions(settings: SettingsStore) {
  return resolveForms(await settings.readForms()).forms.donation.fields.find(
    (field) => field.key === "type",
  )?.options;
}

export function registerDonationRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const authorize = fundraisingAccessPreHandler(auth, persistence, settings);

  app.get(
    "/donations",
    {
      schema: {
        tags: ["donations"],
        querystring: donationListQuerySchema,
        response: { 200: donationListResponseSchema },
      },
      preHandler: authorize,
    },
    async (request) => {
      const { campaignId, cursor, personId, search } = request.query;
      const pageSize = request.query.pageSize ?? DEFAULT_PAGE_SIZE;
      const rows = await persistence.donationRepository.list({
        campaignId,
        cursor,
        personId,
        search,
        pageSize,
        filters: request.query.filters,
      });
      const items = rows.slice(0, pageSize);
      const lastItem = items.at(-1);
      return {
        items: items.map(normalizeDonation),
        ...(rows.length > pageSize && lastItem ? { cursor: lastItem.id } : {}),
      };
    },
  );

  app.post(
    "/donations",
    {
      schema: {
        tags: ["donations"],
        body: donationFieldsSchema,
        response: { 201: donationSchema, 400: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const typeOptions = await getDonationTypeOptions(settings);
      if (!typeOptions?.some(({ value }) => value === request.body.type)) {
        return sendProblem(reply, 400, "Choose a configured donation type.");
      }
      if (!(await persistence.peopleRepository.exists(request.body.personId))) {
        return sendProblem(reply, 400, "Choose an existing person for this donation.");
      }
      const donor = await persistence.peopleRepository.hasDonorRole(request.body.personId);
      if (!donor) {
        return sendProblem(reply, 400, "Choose a person with the donor role for this donation.");
      }
      if (
        request.body.campaignId &&
        !(await persistence.campaignRepository.exists(request.body.campaignId))
      ) {
        return sendProblem(reply, 400, "Choose an existing campaign or leave it blank.");
      }
      const actor = requirePantryAuthContext(request).user.id;
      const row = createAuditedRecord(request.body, actor);
      await persistence.donationRepository.create(row);
      return reply.code(201).send(row);
    },
  );

  app.get(
    "/donations/:donationId",
    {
      schema: {
        tags: ["donations"],
        params: donationParams,
        response: { 200: donationSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const row = await persistence.donationRepository.getById(request.params.donationId);
      return row ? normalizeDonation(row) : sendProblem(reply, 404, "The donation was not found.");
    },
  );

  app.patch(
    "/donations/:donationId",
    {
      schema: {
        tags: ["donations"],
        params: donationParams,
        body: donationUpdateSchema,
        response: { 200: donationSchema, 400: problemDetailsSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const current = await persistence.donationRepository.getById(request.params.donationId);
      if (!current) {
        return sendProblem(reply, 404, "The donation was not found.");
      }
      const normalizedCurrent = normalizeDonation(current);
      const currentDetails = {
        personId: normalizedCurrent.personId,
        campaignId: normalizedCurrent.campaignId,
        date: normalizedCurrent.date,
        amount: normalizedCurrent.amount,
        type: normalizedCurrent.type,
      };
      const details = { ...currentDetails, ...request.body };
      const parsed = donationFieldsSchema.safeParse(details);
      if (!parsed.success) {
        return sendProblem(
          reply,
          400,
          parsed.error.issues[0]?.message ?? "Invalid donation details.",
        );
      }
      if (
        request.body.type !== undefined &&
        request.body.type !== current.type &&
        !(await getDonationTypeOptions(settings))?.some(({ value }) => value === request.body.type)
      ) {
        return sendProblem(reply, 400, "Choose a configured donation type.");
      }
      if (
        request.body.personId !== undefined &&
        !(await persistence.peopleRepository.exists(request.body.personId))
      ) {
        return sendProblem(reply, 400, "Choose an existing person for this donation.");
      }
      if (request.body.personId !== undefined) {
        const donor = await persistence.peopleRepository.hasDonorRole(request.body.personId);
        if (!donor) {
          return sendProblem(reply, 400, "Choose a person with the donor role for this donation.");
        }
      }
      if (
        request.body.campaignId &&
        !(await persistence.campaignRepository.exists(request.body.campaignId))
      ) {
        return sendProblem(reply, 400, "Choose an existing campaign or leave it blank.");
      }
      const row = await persistence.donationRepository.update(request.params.donationId, {
        ...request.body,
        updatedBy: requirePantryAuthContext(request).user.id,
        updatedAt: new Date().toISOString(),
      });
      return row ? normalizeDonation(row) : sendProblem(reply, 404, "The donation was not found.");
    },
  );

  app.delete(
    "/donations/:donationId",
    {
      schema: {
        tags: ["donations"],
        params: donationParams,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const result = await persistence.donationRepository.delete(request.params.donationId);
      return Number(result.numDeletedRows)
        ? reply.code(204).send(null)
        : sendProblem(reply, 404, "The donation was not found.");
    },
  );
}
