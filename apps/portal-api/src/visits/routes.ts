import { randomUUID } from "node:crypto";
import {
  problemDetailsSchema,
  visitEligibilityQuerySchema,
  visitEligibilityResponseSchema,
  visitListQuerySchema,
  visitListResponseSchema,
  visitSchema,
  formatName,
  type VisitListItem,
} from "@thecaringplace/open-pantry-contracts";
import { jsonb, type Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "../auth/auth.js";
import { sql } from "kysely";
import { z } from "zod";
import { contentAccessPreHandler } from "../auth/routes.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import {
  advancedFilterCondition,
  searchPattern,
} from "@thecaringplace/open-pantry-api-common/http/pagination.js";
import type { SettingsStore } from "../settings/settings-store.js";

type Database = Persistence["db"];
const visitIdParamsSchema = z.object({ visitId: z.string().min(1) }).strict();
const visitCursorSchema = z
  .object({ occurredAt: z.iso.datetime({ offset: true }), id: z.string().min(1) })
  .strict();
const PAGE_SIZE = 50;
const visitInputSchema = visitSchema.omit({
  id: true,
  createdBy: true,
  createdAt: true,
  updatedBy: true,
  updatedAt: true,
});
type VisitInput = z.infer<typeof visitInputSchema>;
const VISIT_FILTER_FIELDS = new Set(Object.keys(visitSchema.shape));

function encodeVisitCursor(cursor: z.infer<typeof visitCursorSchema>): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

function decodeVisitCursor(cursor: string) {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    const result = visitCursorSchema.safeParse(value);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function registerVisitRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const authorize = contentAccessPreHandler(auth, persistence.pool, settings);
  const db = persistence.db;

  app.get(
    "/visits",
    {
      schema: {
        tags: ["visits"],
        summary: "List visits",
        querystring: visitListQuerySchema,
        response: {
          200: visitListResponseSchema,
          400: problemDetailsSchema,
          503: problemDetailsSchema,
        },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const query = request.query;
      const cursor = query.cursor ? decodeVisitCursor(query.cursor) : null;
      if (query.cursor && !cursor) {
        return sendProblem(reply, 400, "The visit cursor is invalid.");
      }
      const pattern = searchPattern(query.search ?? "");
      let baseQuery = db
        .selectFrom("visits as v")
        .innerJoin("people as client", "client.id", "v.clientId")
        .leftJoin("people as runner", "runner.id", "v.performedByVolunteerId")
        .where(sql<boolean>`client.roles @> ARRAY['client']::text[]`)
        .where(sql<boolean>`(runner.id is null or runner.roles @> ARRAY['volunteer']::text[])`);
      if (query.search) {
        baseQuery = baseQuery.where((expression) =>
          expression.or([
            sql<boolean>`${sql.ref("v.legacyId")} ilike ${pattern}`,
            sql<boolean>`${sql.ref("v.status")} ilike ${pattern}`,
            sql<boolean>`${sql.ref("v.occurredAt")}::text ilike ${pattern}`,
            sql<boolean>`${sql.ref("runner.firstName")} ilike ${pattern}`,
            sql<boolean>`${sql.ref("runner.lastName")} ilike ${pattern}`,
            sql<boolean>`concat_ws(' ', ${sql.ref("client.firstName")}, nullif(${sql.ref("client.middleName")}, ''), ${sql.ref("client.lastName")}) ilike ${pattern}`,
            sql<boolean>`${sql.ref("client.legacyId")} ilike ${pattern}`,
            sql<boolean>`${sql.ref("v.administrations")}::text ilike ${pattern}`,
          ]),
        );
      }
      if (query.clientId) {
        baseQuery = baseQuery.where("v.clientId", "=", query.clientId);
      }
      for (const filter of query.filters ?? []) {
        baseQuery = baseQuery.where(advancedFilterCondition("v", filter, VISIT_FILTER_FIELDS));
      }
      if (cursor) {
        baseQuery = baseQuery.where((expression) =>
          expression.or([
            expression("v.occurredAt", "<", cursor.occurredAt),
            expression.and([
              expression("v.occurredAt", "=", cursor.occurredAt),
              expression("v.id", ">", cursor.id),
            ]),
          ]),
        );
      }

      const rows = await baseQuery
        .select(["v.id", "v.occurredAt"])
        .orderBy("v.occurredAt", "desc")
        .orderBy("v.id")
        .limit(PAGE_SIZE + 1)
        .execute();
      const page = rows.slice(0, PAGE_SIZE);
      const visits = await loadVisits(
        db,
        page.map(({ id }) => id),
      );
      const lastVisit = page.at(-1);
      const response = {
        items: visits,
        ...(rows.length > PAGE_SIZE && lastVisit
          ? {
              cursor: encodeVisitCursor({
                id: lastVisit.id,
                occurredAt: new Date(lastVisit.occurredAt).toISOString(),
              }),
            }
          : {}),
      };
      return response;
    },
  );

  app.get(
    "/visits/eligibility",
    {
      schema: {
        tags: ["visits"],
        summary: "Check service frequency eligibility for a visit",
        querystring: visitEligibilityQuerySchema,
        response: { 200: visitEligibilityResponseSchema },
      },
      preHandler: authorize,
    },
    async (request) => {
      const { clientId, occurredAt } = request.query;
      const serviceIds =
        typeof request.query.serviceIds === "string"
          ? [request.query.serviceIds]
          : request.query.serviceIds;
      if (serviceIds.length === 0) {
        return { ineligibleCategories: [] };
      }

      const client = await db
        .selectFrom("people")
        .select(["id", "householdId"])
        .where("id", "=", clientId)
        .where(sql<boolean>`roles @> ARRAY['client']::text[]`)
        .executeTakeFirst();
      if (!client) {
        return { ineligibleCategories: [] };
      }

      const requestedServices = await db
        .selectFrom("serviceDefinitions as service")
        .innerJoin("serviceCategories as category", "category.id", "service.categoryId")
        .select([
          "service.id as serviceId",
          "service.name as serviceName",
          "category.id as categoryId",
          "category.name as categoryName",
          "category.times",
          "category.per",
          "category.periodUnit",
          "category.recordBy",
        ])
        .where("service.id", "in", serviceIds)
        .execute();

      const categories = new Map<
        string,
        {
          categoryId: string;
          categoryName: string;
          times: number;
          per: number;
          periodUnit: "day" | "week" | "month" | "year";
          recordBy: "client" | "household";
          serviceIds: Set<string>;
          serviceNames: Set<string>;
          clientIds: Set<string>;
          periodStart: Date;
        }
      >();

      for (const service of requestedServices) {
        const times = z.coerce.number().int().min(1).parse(service.times);
        const per = z.coerce.number().int().min(1).parse(service.per);
        const periodStart = subtractEligibilityPeriod(
          new Date(occurredAt),
          per,
          service.periodUnit,
        );
        const existing = categories.get(service.categoryId);
        if (existing) {
          existing.serviceIds.add(service.serviceId);
          existing.serviceNames.add(service.serviceName);
          if (periodStart < existing.periodStart) {
            existing.periodStart = periodStart;
          }
        } else {
          categories.set(service.categoryId, {
            categoryId: service.categoryId,
            categoryName: service.categoryName,
            times,
            per,
            periodUnit: service.periodUnit,
            recordBy: service.recordBy,
            serviceIds: new Set([service.serviceId]),
            serviceNames: new Set([service.serviceName]),
            clientIds: new Set([client.id]),
            periodStart,
          });
        }
      }

      if (categories.size === 0) {
        return { ineligibleCategories: [] };
      }

      const categoryServiceRows = await db
        .selectFrom("serviceDefinitions")
        .select(["id", "categoryId"])
        .where(
          "categoryId",
          "in",
          [...categories.values()].map(({ categoryId }) => categoryId),
        )
        .execute();
      for (const service of categoryServiceRows) {
        categories.get(service.categoryId)?.serviceIds.add(service.id);
      }

      const householdCategories = [...categories.values()].filter(
        (category) => category.recordBy === "household",
      );
      if (householdCategories.length > 0) {
        const householdClients = await db
          .selectFrom("people")
          .select("id")
          .where("householdId", "=", client.householdId)
          .where(sql<boolean>`roles @> ARRAY['client']::text[]`)
          .execute();
        const householdClientIds = new Set(householdClients.map(({ id }) => id));
        for (const category of householdCategories) {
          category.clientIds = householdClientIds;
        }
      }

      const clientIds = [
        ...new Set([...categories.values()].flatMap((category) => [...category.clientIds])),
      ];
      const periodStarts = [...categories.values()].map(({ periodStart }) => periodStart);
      const earliestPeriodStart = new Date(
        Math.min(...periodStarts.map((start) => start.getTime())),
      );
      const previousVisits = await db
        .selectFrom("visits")
        .select(["clientId", "occurredAt", "administrations"])
        .where("clientId", "in", clientIds)
        .where("occurredAt", ">", earliestPeriodStart.toISOString())
        .where("occurredAt", "<=", occurredAt)
        .where("status", "!=", "cancelled")
        .execute();

      return {
        ineligibleCategories: [...categories.values()].flatMap((category) => {
          const previousUses = previousVisits.filter(
            (visit) =>
              category.clientIds.has(visit.clientId) &&
              new Date(visit.occurredAt) > category.periodStart &&
              visit.administrations.some((item) => category.serviceIds.has(item.serviceId)),
          ).length;
          return previousUses >= category.times
            ? [
                {
                  categoryId: category.categoryId,
                  categoryName: category.categoryName,
                  serviceNames: [...category.serviceNames],
                  times: category.times,
                  per: category.per,
                  periodUnit: category.periodUnit,
                  recordBy: category.recordBy,
                  previousUses,
                },
              ]
            : [];
        }),
      };
    },
  );

  app.get(
    "/visits/:visitId",
    {
      schema: {
        tags: ["visits"],
        summary: "Get a visit",
        params: visitIdParamsSchema,
        response: { 200: visitSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const visit = (await loadVisits(db, [request.params.visitId]))[0];
      if (!visit) {
        return sendProblem(reply, 404, "The requested visit was not found.");
      }
      return visit;
    },
  );

  app.post(
    "/visits",
    {
      schema: {
        tags: ["visits"],
        summary: "Create a visit",
        body: visitInputSchema,
        response: { 201: visitSchema, 400: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const visitId = randomUUID();
      const saved = await saveVisit(
        db,
        visitId,
        request.body,
        request.pantryAuthContext!.user.id,
        "create",
      );
      if (!saved) {
        return sendProblem(reply, 400, "Choose a valid client and services.");
      }
      const visit = (await loadVisits(db, [visitId]))[0]!;
      return reply.code(201).send(visit);
    },
  );

  app.patch(
    "/visits/:visitId",
    {
      schema: {
        tags: ["visits"],
        summary: "Update a visit",
        params: visitIdParamsSchema,
        body: visitInputSchema,
        response: {
          200: visitSchema,
          400: problemDetailsSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const { visitId } = request.params;
      const saved = await saveVisit(
        db,
        visitId,
        request.body,
        request.pantryAuthContext!.user.id,
        "update",
      );
      if (saved === "missing") {
        return sendProblem(reply, 404, "The requested visit was not found.");
      }
      if (!saved) {
        return sendProblem(reply, 400, "Choose a valid client and services.");
      }
      const visit = (await loadVisits(db, [visitId]))[0]!;
      return visit;
    },
  );

  app.delete(
    "/visits/:visitId",
    {
      schema: {
        tags: ["visits"],
        summary: "Delete a visit",
        params: visitIdParamsSchema,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const result = await db
        .deleteFrom("visits")
        .where("id", "=", request.params.visitId)
        .executeTakeFirst();
      if (Number(result.numDeletedRows) === 0) {
        return sendProblem(reply, 404, "The requested visit was not found.");
      }
      return reply.code(204).send(null);
    },
  );
}

async function loadVisits(db: Database, visitIds: string[]): Promise<VisitListItem[]> {
  if (visitIds.length === 0) {
    return [];
  }
  const rows = await db
    .selectFrom("visits as v")
    .innerJoin("people as client", "client.id", "v.clientId")
    .leftJoin("people as runner", "runner.id", "v.performedByVolunteerId")
    .where(sql<boolean>`client.roles @> ARRAY['client']::text[]`)
    .where(sql<boolean>`runner.id is null or runner.roles @> ARRAY['volunteer']::text[]`)
    .select([
      "v.id",
      "v.occurredAt",
      "v.clientId",
      "v.status",
      "v.legacyId",
      "v.performedByVolunteerId",
      "runner.firstName as performedByFirstName",
      "runner.lastName as performedByLastName",
      "v.administrations",
      "v.customFields",
      "v.createdBy",
      "v.createdAt",
      "v.updatedBy",
      "v.updatedAt",
    ])
    .select(
      sql<string>`concat_ws(' ', ${sql.ref("client.firstName")}, nullif(${sql.ref("client.middleName")}, ''), ${sql.ref("client.lastName")})`.as(
        "clientName",
      ),
    )
    .where("v.id", "in", visitIds)
    .orderBy("v.occurredAt", "desc")
    .orderBy("v.id")
    .execute();

  const serviceIds = [
    ...new Set(rows.flatMap((row) => row.administrations.map((item) => item.serviceId))),
  ];
  const services = serviceIds.length
    ? await db
        .selectFrom("serviceDefinitions")
        .select(["id", "name"])
        .where("id", "in", serviceIds)
        .execute()
    : [];
  const serviceNameById = new Map(services.map((service) => [service.id, service.name]));
  const loaded = rows.map((row) => ({
    id: row.id,
    occurredAt: new Date(row.occurredAt).toISOString(),
    clientId: row.clientId,
    clientName: row.clientName,
    status: row.status,
    legacyId: row.legacyId,
    performedByVolunteerId: row.performedByVolunteerId,
    performedByName: formatName({
      firstName: row.performedByFirstName,
      middleName: null,
      lastName: row.performedByLastName,
      id: row.performedByVolunteerId ?? "",
    }),
    administrations: row.administrations.map((administration) => ({
      ...administration,
      serviceName: serviceNameById.get(administration.serviceId) ?? administration.serviceId,
      customFields: administration.customFields ?? {},
    })),
    customFields: row.customFields,
    createdBy: row.createdBy,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedBy: row.updatedBy,
    updatedAt: new Date(row.updatedAt).toISOString(),
  }));
  const byId = new Map(loaded.map((visit) => [visit.id, visit]));
  return visitIds.flatMap((id) => {
    const visit = byId.get(id);
    return visit ? [visit] : [];
  });
}

async function saveVisit(
  db: Database,
  visitId: string,
  input: VisitInput,
  actorId: string,
  mode: "create" | "update",
): Promise<boolean | "missing"> {
  return db.transaction().execute(async (transaction) => {
    const existing = await transaction
      .selectFrom("visits")
      .select("id")
      .where("id", "=", visitId)
      .executeTakeFirst();
    if (mode === "update" && !existing) {
      return "missing";
    }
    if (!(await referencesExist(transaction, input))) {
      return false;
    }
    if (existing) {
      await transaction
        .updateTable("visits")
        .set({
          occurredAt: input.occurredAt,
          status: input.status,
          legacyId: input.legacyId,
          performedByVolunteerId: input.performedByVolunteerId,
          clientId: input.clientId,
          administrations: jsonb(input.administrations),
          customFields: input.customFields ?? {},
          updatedAt: new Date().toISOString(),
          updatedBy: actorId,
        })
        .where("id", "=", visitId)
        .execute();
      return true;
    }
    await transaction
      .insertInto("visits")
      .values({
        id: visitId,
        occurredAt: input.occurredAt,
        status: input.status,
        legacyId: input.legacyId,
        performedByVolunteerId: input.performedByVolunteerId,
        clientId: input.clientId,
        administrations: jsonb(input.administrations),
        customFields: input.customFields ?? {},
        createdBy: actorId,
        updatedBy: actorId,
      })
      .execute();
    return true;
  });
}

async function referencesExist(db: Database, input: VisitInput): Promise<boolean> {
  const serviceIds = [...new Set(input.administrations.map(({ serviceId }) => serviceId))];
  const [client, services, runner] = await Promise.all([
    db
      .selectFrom("people")
      .select("id")
      .where("id", "=", input.clientId)
      .where(sql<boolean>`roles @> ARRAY['client']::text[]`)
      .executeTakeFirst(),
    serviceIds.length
      ? db.selectFrom("serviceDefinitions").select("id").where("id", "in", serviceIds).execute()
      : Promise.resolve([]),
    input.performedByVolunteerId
      ? db
          .selectFrom("people")
          .select("id")
          .where("id", "=", input.performedByVolunteerId)
          .where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`)
          .executeTakeFirst()
      : Promise.resolve(true),
  ]);
  return Boolean(client) && services.length === serviceIds.length && Boolean(runner);
}

function subtractEligibilityPeriod(
  date: Date,
  count: number,
  unit: "day" | "week" | "month" | "year",
): Date {
  const result = new Date(date);
  if (unit === "day" || unit === "week") {
    result.setUTCDate(result.getUTCDate() - count * (unit === "week" ? 7 : 1));
    return result;
  }

  const dayOfMonth = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() - count * (unit === "year" ? 12 : 1));
  const finalDayOfMonth = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(dayOfMonth, finalDayOfMonth));
  return result;
}
