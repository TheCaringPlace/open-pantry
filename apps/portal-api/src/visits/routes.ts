import { requirePantryAuthContext } from "../auth/auth-context.js";
import { randomUUID } from "node:crypto";
import {
  problemDetailsSchema,
  visitEligibilityQuerySchema,
  visitEligibilityResponseSchema,
  visitIncomeBandPreviewRequestSchema,
  visitIncomeBandPreviewResponseSchema,
  visitInputSchema,
  visitListQuerySchema,
  visitListResponseSchema,
  visitSchema,
  DEFAULT_PAGE_SIZE,
  formatName,
  findIncomeBand,
  type VisitListItem,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "../auth/auth.js";
import { z } from "zod";
import { contentAccessPreHandler, resourceAccessPreHandler } from "../auth/routes.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import type { SettingsStore } from "../settings/settings-store.js";

const visitIdParamsSchema = z.object({ visitId: z.string().min(1) }).strict();
const visitCursorSchema = z
  .object({ occurredAt: z.iso.datetime({ offset: true }), id: z.string().min(1) })
  .strict();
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
  const authorize = contentAccessPreHandler(auth, persistence, settings);

  app.post(
    "/visits/income-band-preview",
    {
      schema: {
        tags: ["visits"],
        summary: "Preview a visit income band",
        body: visitIncomeBandPreviewRequestSchema,
        response: {
          200: visitIncomeBandPreviewResponseSchema,
          400: problemDetailsSchema,
          503: problemDetailsSchema,
        },
      },
      preHandler: authorize,
    },
    async ({ body }) => {
      const incomeBandSettings = await settings.readIncomeBands();
      return {
        incomeBand: findIncomeBand(body.monthlyIncomeTotal, body.householdSize, incomeBandSettings),
        currency: incomeBandSettings.currency,
      };
    },
  );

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
      const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
      const cursor = query.cursor ? decodeVisitCursor(query.cursor) : null;
      if (query.cursor && !cursor) {
        return sendProblem(reply, 400, "The visit cursor is invalid.");
      }
      const rows = await persistence.visitRepository.listIds({
        cursor,
        pageSize,
        search: query.search,
        clientId: query.clientId,
        filters: query.filters,
      });
      const page = rows.slice(0, pageSize);
      const visits = await loadVisits(
        persistence,
        page.map(({ id }) => id),
      );
      const lastVisit = page.at(-1);
      const response = {
        items: visits,
        ...(rows.length > pageSize && lastVisit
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

      const client = await persistence.peopleRepository.isClient(clientId);
      if (!client) {
        return { ineligibleCategories: [] };
      }

      const requestedServices =
        await persistence.serviceDefinitionRepository.listWithCategories(serviceIds);

      const categories = new Map<
        string,
        {
          categoryId: string;
          categoryName: string;
          times: number;
          per: number;
          periodUnit: "day" | "week" | "month" | "year";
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

      const categoryServiceRows = await persistence.serviceDefinitionRepository.listForCategories(
        [...categories.values()].map(({ categoryId }) => categoryId),
      );
      for (const service of categoryServiceRows) {
        categories.get(service.categoryId)?.serviceIds.add(service.id);
      }

      const clientIds = [
        ...new Set([...categories.values()].flatMap((category) => [...category.clientIds])),
      ];
      const periodStarts = [...categories.values()].map(({ periodStart }) => periodStart);
      const earliestPeriodStart = new Date(
        Math.min(...periodStarts.map((start) => start.getTime())),
      );
      const previousVisits = await persistence.visitRepository.previousVisits(
        clientIds,
        earliestPeriodStart.toISOString(),
        occurredAt,
      );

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
      preHandler: resourceAccessPreHandler(auth, persistence, settings, "visit"),
    },
    async (request, reply) => {
      const visit = (await loadVisits(persistence, [request.params.visitId]))[0];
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
      const incomeBands = await settings.readIncomeBands();
      const saved = await persistence.visitRepository.save(
        visitId,
        request.body,
        requirePantryAuthContext(request).user.id,
        "create",
        incomeBands,
      );
      if (!saved) {
        return sendProblem(reply, 400, "Choose a valid client and services.");
      }
      const visit = (await loadVisits(persistence, [visitId]))[0];
      if (!visit) {
        throw new Error("Saved visit could not be loaded");
      }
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
      const incomeBands = await settings.readIncomeBands();
      const saved = await persistence.visitRepository.save(
        visitId,
        request.body,
        requirePantryAuthContext(request).user.id,
        "update",
        incomeBands,
      );
      if (saved === "missing") {
        return sendProblem(reply, 404, "The requested visit was not found.");
      }
      if (!saved) {
        return sendProblem(reply, 400, "Choose a valid client and services.");
      }
      const visit = (await loadVisits(persistence, [visitId]))[0];
      if (!visit) {
        return sendProblem(reply, 404, "The requested visit was not found.");
      }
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
      const result = await persistence.visitRepository.delete(request.params.visitId);
      if (Number(result.numDeletedRows) === 0) {
        return sendProblem(reply, 404, "The requested visit was not found.");
      }
      return reply.code(204).send(null);
    },
  );
}

export async function loadVisits(
  persistence: Persistence,
  visitIds: string[],
): Promise<VisitListItem[]> {
  if (visitIds.length === 0) {
    return [];
  }
  const rows = await persistence.visitRepository.loadRows(visitIds);

  const serviceIds = [
    ...new Set(rows.flatMap((row) => row.administrations.map((item) => item.serviceId))),
  ];
  const services = await persistence.serviceDefinitionRepository.listNames(serviceIds);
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
      customFields: administration.customFields,
    })),
    clientSnapshot: row.clientSnapshot ?? null,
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
