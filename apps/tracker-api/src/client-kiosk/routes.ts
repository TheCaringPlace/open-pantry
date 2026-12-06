import { createHash, randomUUID } from "node:crypto";
import {
  clientBadgeLookupRequestSchema,
  clientKioskCompleteVisitRequestSchema,
  clientKioskCompleteVisitResponseSchema,
  clientKioskLookupResponseSchema,
  clientKioskServicesRequestSchema,
  clientKioskServicesResponseSchema,
  clientKioskStartVisitRequestSchema,
  clientKioskStartVisitResponseSchema,
  problemDetailsSchema,
  timeTrackerFacilitiesResponseSchema,
  timeTrackerSetupRequestSchema,
  timeTrackerSetupResponseSchema,
  type Visit,
  type FormsResponse,
} from "@thecaringplace/open-pantry-contracts";
import type { PersistenceDatabase } from "@thecaringplace/open-pantry-persistence";
import { Kysely, sql } from "kysely";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import {
  signTimeTrackerToken,
  trackerTokenLifetimeSeconds,
  verifyTimeTrackerToken,
} from "@thecaringplace/open-pantry-api-common/time-tracking/tracker-token.js";

type Database = Kysely<PersistenceDatabase>;
type ClientKioskFormsStore = { read(): Promise<FormsResponse> };
const clientSessionLifetimeSeconds = 10 * 60;

export function registerClientKioskRoutes(
  app: PantryFastifyInstance,
  db: Database,
  formsStore: ClientKioskFormsStore,
): void {
  app.get(
    "/client-kiosk/facilities",
    { schema: { tags: ["client kiosk"], response: { 200: timeTrackerFacilitiesResponseSchema } } },
    async (_request, reply) => {
      const facilities = await db
        .selectFrom("facilities")
        .select(["id", "name"])
        .where("active", "=", true)
        .orderBy("name")
        .execute();
      return reply.header("cache-control", "no-store").send({ facilities });
    },
  );

  app.post(
    "/client-kiosk/setup",
    {
      schema: {
        tags: ["client kiosk"],
        body: timeTrackerSetupRequestSchema,
        response: { 200: timeTrackerSetupResponseSchema, 401: problemDetailsSchema },
      },
    },
    async (request, reply) => {
      const setup = verifyTimeTrackerToken(request.body.setupCode, "setup");
      const facility =
        setup?.facilityId === request.body.facilityId
          ? await db
              .selectFrom("facilities")
              .select(["id", "name", "timezone", "hours"])
              .where("id", "=", setup.facilityId)
              .where("active", "=", true)
              .executeTakeFirst()
          : undefined;
      if (!facility) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The facility or setup code is invalid.",
        );
      }
      return reply.header("cache-control", "no-store").send({
        facility,
        token: signTimeTrackerToken(
          { purpose: "tracker", facilityId: facility.id },
          trackerTokenLifetimeSeconds,
        ),
      });
    },
  );

  app.post(
    "/client-kiosk/services",
    {
      schema: {
        tags: ["client kiosk"],
        body: clientKioskServicesRequestSchema,
        response: { 200: clientKioskServicesResponseSchema, 401: problemDetailsSchema },
      },
    },
    async (request, reply) => {
      const facility = await authorizeKiosk(db, request.body.trackerToken, request.body.facilityId);
      if (!facility) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The kiosk credentials are invalid.",
        );
      }
      const services = await db
        .selectFrom("serviceDefinitions")
        .select(["id", "name"])
        .where("active", "=", true)
        .orderBy("name")
        .execute();
      const { forms } = await formsStore.read();
      return reply.header("cache-control", "no-store").send({
        services,
        forms: {
          visit: forms.visit.fields,
          service_administration: forms.service_administration.fields,
        },
      });
    },
  );

  app.post(
    "/client-kiosk/badge-lookup",
    {
      schema: {
        tags: ["client kiosk"],
        body: clientBadgeLookupRequestSchema,
        response: { 200: clientKioskLookupResponseSchema, 401: problemDetailsSchema },
      },
    },
    async (request, reply) => {
      const facility = await authorizeKiosk(db, request.body.trackerToken, request.body.facilityId);
      if (!facility) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The kiosk credentials are invalid.",
        );
      }
      const tokenHash = createHash("sha256").update(request.body.badgeToken).digest("hex");
      const client = await db
        .selectFrom("clientBadges")
        .innerJoin("people", "people.id", "clientBadges.personId")
        .select([
          "people.id",
          "people.firstName",
          "people.middleName",
          "people.lastName",
          "people.roles",
        ])
        .where("clientBadges.tokenHash", "=", tokenHash)
        .where("clientBadges.revokedAt", "is", null)
        .executeTakeFirst();
      if (!client || !client.roles.includes("client")) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "That client badge could not be verified.",
        );
      }
      const currentVisit = await db
        .selectFrom("visits")
        .selectAll()
        .where("clientId", "=", client.id)
        .where("status", "=", "in_progress")
        .orderBy("occurredAt", "desc")
        .executeTakeFirst();
      const sessionToken = currentVisit
        ? signTimeTrackerToken(
            {
              purpose: "client-session",
              facilityId: facility.id,
              clientId: client.id,
              action: "complete-visit",
              visitId: currentVisit.id,
            },
            clientSessionLifetimeSeconds,
          )
        : signTimeTrackerToken(
            {
              purpose: "client-session",
              facilityId: facility.id,
              clientId: client.id,
              action: "start-visit",
            },
            clientSessionLifetimeSeconds,
          );
      return reply.header("cache-control", "no-store").send({
        facilityId: facility.id,
        sessionToken,
        clientId: client.id,
        displayName: [client.firstName, client.middleName, client.lastName]
          .filter(Boolean)
          .join(" "),
        currentVisit: currentVisit ?? null,
      });
    },
  );

  app.post(
    "/client-kiosk/start-visit",
    {
      schema: {
        tags: ["client kiosk"],
        body: clientKioskStartVisitRequestSchema,
        response: {
          200: clientKioskStartVisitResponseSchema,
          401: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const session = verifyTimeTrackerToken(request.body.sessionToken, "client-session");
      if (!session || session.action !== "start-visit") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The client session is invalid or expired.",
        );
      }
      const now = new Date().toISOString();
      return db.transaction().execute(async (transaction) => {
        const client = await transaction
          .selectFrom("people")
          .select(["id", "roles"])
          .where("id", "=", session.clientId)
          .where(sql<boolean>`roles @> ARRAY['client']::text[]`)
          .forUpdate()
          .executeTakeFirst();
        const facility = await transaction
          .selectFrom("facilities")
          .select("id")
          .where("id", "=", session.facilityId)
          .where("active", "=", true)
          .executeTakeFirst();
        if (!client || !facility) {
          return sendProblem(
            reply.header("cache-control", "no-store"),
            401,
            "The client session is no longer valid.",
          );
        }
        const existing = await transaction
          .selectFrom("visits")
          .select("id")
          .where("clientId", "=", client.id)
          .where("status", "=", "in_progress")
          .executeTakeFirst();
        if (existing) {
          return sendProblem(
            reply.header("cache-control", "no-store"),
            409,
            "This client already has a visit in progress.",
          );
        }
        const serviceIds = [
          ...new Set(request.body.administrations.map(({ serviceId }) => serviceId)),
        ];
        const validServices = serviceIds.length
          ? await transaction
              .selectFrom("serviceDefinitions")
              .select(["id", "name"])
              .where("id", "in", serviceIds)
              .where("active", "=", true)
              .execute()
          : [];
        if (validServices.length !== serviceIds.length) {
          return sendProblem(
            reply.header("cache-control", "no-store"),
            400,
            "Choose active services for this visit.",
          );
        }
        const names = new Map(validServices.map(({ id, name }) => [id, name]));
        const visit: Visit = {
          id: randomUUID(),
          occurredAt: request.body.occurredAt,
          performedByVolunteerId: null,
          status: "in_progress",
          legacyId: request.body.legacyId,
          clientId: client.id,
          administrations: request.body.administrations.map((item) => ({
            serviceId: item.serviceId,
            serviceName: names.get(item.serviceId)!,
            quantity: item.quantity,
            comments: item.comments ?? "",
            customFields: item.customFields ?? {},
          })),
          clientSnapshot: null,
          customFields: request.body.customFields,
          createdBy: client.id,
          createdAt: now,
          updatedBy: client.id,
          updatedAt: now,
        };
        await transaction.insertInto("visits").values(visit).execute();
        return reply.header("cache-control", "no-store").send({
          visit,
          sessionToken: signTimeTrackerToken(
            {
              purpose: "client-session",
              facilityId: facility.id,
              clientId: client.id,
              action: "complete-visit",
              visitId: visit.id,
            },
            clientSessionLifetimeSeconds,
          ),
        });
      });
    },
  );

  app.post(
    "/client-kiosk/complete-visit",
    {
      schema: {
        tags: ["client kiosk"],
        body: clientKioskCompleteVisitRequestSchema,
        response: {
          200: clientKioskCompleteVisitResponseSchema,
          401: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const session = verifyTimeTrackerToken(request.body.sessionToken, "client-session");
      if (!session || session.action !== "complete-visit") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The client session is invalid or expired.",
        );
      }
      const completedAt = new Date().toISOString();
      const updated = await db.transaction().execute(async (transaction) => {
        const client = await transaction
          .selectFrom("people")
          .select(["id", "roles"])
          .where("id", "=", session.clientId)
          .where(sql<boolean>`roles @> ARRAY['client']::text[]`)
          .forUpdate()
          .executeTakeFirst();
        const facility = await transaction
          .selectFrom("facilities")
          .select("id")
          .where("id", "=", session.facilityId)
          .where("active", "=", true)
          .executeTakeFirst();
        if (!client || !facility) {
          return "invalid" as const;
        }
        const visit = await transaction
          .selectFrom("visits")
          .select("id")
          .where("id", "=", session.visitId)
          .where("clientId", "=", client.id)
          .where("status", "=", "in_progress")
          .forUpdate()
          .executeTakeFirst();
        if (!visit) {
          return "missing" as const;
        }
        await transaction
          .updateTable("visits")
          .set({ status: "completed", updatedBy: client.id, updatedAt: completedAt })
          .where("id", "=", visit.id)
          .execute();
        return visit.id;
      });
      if (updated === "invalid") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The client session is no longer valid.",
        );
      }
      if (updated === "missing") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          409,
          "This visit is no longer in progress.",
        );
      }
      return reply.header("cache-control", "no-store").send({ visitId: updated, completedAt });
    },
  );
}

async function authorizeKiosk(db: Database, token: string, facilityId: string) {
  const claims = verifyTimeTrackerToken(token, "tracker");
  if (!claims || claims.facilityId !== facilityId) {
    return null;
  }
  return db
    .selectFrom("facilities")
    .select("id")
    .where("id", "=", claims.facilityId)
    .where("active", "=", true)
    .executeTakeFirst();
}
