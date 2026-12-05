import { randomUUID } from "node:crypto";
import {
  DEFAULT_PAGE_SIZE,
  donationFieldsSchema,
  donationListResponseSchema,
  donationSchema,
  paginationQuerySchema,
  problemDetailsSchema,
  resolveForms,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import {
  advancedFilterCondition,
  searchPattern,
} from "@thecaringplace/open-pantry-api-common/http/pagination.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import { sql } from "kysely";
import { z } from "zod";
import type { PantryAuth } from "../auth/auth.js";
import { fundraisingAccessPreHandler } from "../auth/routes.js";
import type { SettingsStore } from "../settings/settings-store.js";

const donationParams = z.object({ donationId: z.string().min(1) }).strict();
const donationListQuerySchema = paginationQuerySchema.extend({
  campaignId: z.string().min(1).optional(),
  personId: z.string().min(1).optional(),
});
const DONATION_FILTER_FIELDS = new Set(Object.keys(donationSchema.shape));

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
  const { db, pool } = persistence;
  const authorize = fundraisingAccessPreHandler(auth, pool, settings);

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
      let query = db
        .selectFrom("donations")
        .innerJoin("people", "people.id", "donations.personId")
        .leftJoin("campaigns", "campaigns.id", "donations.campaignId")
        .selectAll("donations")
        .select([
          sql<string>`concat_ws(' ', people."firstName", people."middleName", people."lastName")`.as(
            "personName",
          ),
          sql<string | null>`campaigns.name`.as("campaignName"),
        ])
        .orderBy("donations.id")
        .limit(pageSize + 1);
      if (cursor) {
        query = query.where("donations.id", ">", cursor);
      }
      if (campaignId) {
        query = query.where("donations.campaignId", "=", campaignId);
      }
      if (personId) {
        query = query.where("donations.personId", "=", personId);
      }
      if (search) {
        const pattern = searchPattern(search);
        query = query.where((expression) =>
          expression.or([
            expression("people.firstName", "ilike", pattern),
            expression("people.lastName", "ilike", pattern),
            expression("campaigns.name", "ilike", pattern),
            expression("donations.type", "ilike", pattern),
          ]),
        );
      }
      for (const filter of request.query.filters ?? []) {
        query = query.where(advancedFilterCondition("donations", filter, DONATION_FILTER_FIELDS));
      }
      const rows = await query.execute();
      const items = rows.slice(0, pageSize);
      return {
        items: items.map(normalizeDonation),
        ...(rows.length > pageSize && items.length ? { cursor: items.at(-1)!.id } : {}),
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
      if (
        !(await db
          .selectFrom("people")
          .select(["id", "roles"])
          .where("id", "=", request.body.personId)
          .executeTakeFirst())
      ) {
        return sendProblem(reply, 400, "Choose an existing person for this donation.");
      }
      const donor = await db
        .selectFrom("people")
        .select("id")
        .where("id", "=", request.body.personId)
        .where(sql<boolean>`roles @> ARRAY['donor']::text[]`)
        .executeTakeFirst();
      if (!donor) {
        return sendProblem(reply, 400, "Choose a person with the donor role for this donation.");
      }
      if (
        request.body.campaignId &&
        !(await db
          .selectFrom("campaigns")
          .select("id")
          .where("id", "=", request.body.campaignId)
          .executeTakeFirst())
      ) {
        return sendProblem(reply, 400, "Choose an existing campaign or leave it blank.");
      }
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
      await db.insertInto("donations").values(row).execute();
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
      const row = await db
        .selectFrom("donations")
        .selectAll()
        .where("id", "=", request.params.donationId)
        .executeTakeFirst();
      return row ? normalizeDonation(row) : sendProblem(reply, 404, "The donation was not found.");
    },
  );

  app.patch(
    "/donations/:donationId",
    {
      schema: {
        tags: ["donations"],
        params: donationParams,
        body: donationFieldsSchema.partial(),
        response: { 200: donationSchema, 400: problemDetailsSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const current = await db
        .selectFrom("donations")
        .selectAll()
        .where("id", "=", request.params.donationId)
        .executeTakeFirst();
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
        !(await db
          .selectFrom("people")
          .select("id")
          .where("id", "=", request.body.personId)
          .executeTakeFirst())
      ) {
        return sendProblem(reply, 400, "Choose an existing person for this donation.");
      }
      if (request.body.personId !== undefined) {
        const donor = await db
          .selectFrom("people")
          .select("id")
          .where("id", "=", request.body.personId)
          .where(sql<boolean>`roles @> ARRAY['donor']::text[]`)
          .executeTakeFirst();
        if (!donor) {
          return sendProblem(reply, 400, "Choose a person with the donor role for this donation.");
        }
      }
      if (
        request.body.campaignId &&
        !(await db
          .selectFrom("campaigns")
          .select("id")
          .where("id", "=", request.body.campaignId)
          .executeTakeFirst())
      ) {
        return sendProblem(reply, 400, "Choose an existing campaign or leave it blank.");
      }
      const row = await db
        .updateTable("donations")
        .set({
          ...request.body,
          updatedBy: request.pantryAuthContext!.user.id,
          updatedAt: new Date().toISOString(),
        })
        .where("id", "=", request.params.donationId)
        .returningAll()
        .executeTakeFirst();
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
      const result = await db
        .deleteFrom("donations")
        .where("id", "=", request.params.donationId)
        .executeTakeFirst();
      return Number(result.numDeletedRows)
        ? reply.code(204).send(null)
        : sendProblem(reply, 404, "The donation was not found.");
    },
  );
}
