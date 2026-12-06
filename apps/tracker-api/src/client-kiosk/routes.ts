import { createHash } from "node:crypto";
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
  type FormsResponse,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import {
  signTimeTrackerToken,
  trackerTokenLifetimeSeconds,
  verifyTimeTrackerToken,
} from "@thecaringplace/open-pantry-api-common/time-tracking/tracker-token.js";

type ClientKioskFormsStore = { read(): Promise<FormsResponse> };
const clientSessionLifetimeSeconds = 10 * 60;

export function registerClientKioskRoutes(
  app: PantryFastifyInstance,
  persistence: Persistence,
  formsStore: ClientKioskFormsStore,
): void {
  app.get(
    "/client-kiosk/facilities",
    { schema: { tags: ["client kiosk"], response: { 200: timeTrackerFacilitiesResponseSchema } } },
    async (_request, reply) => {
      const facilities = await persistence.facilityRepository.listActive();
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
          ? await persistence.facilityRepository.getActiveDetails(setup.facilityId)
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
      const facility = await authorizeKiosk(
        persistence,
        request.body.trackerToken,
        request.body.facilityId,
      );
      if (!facility) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The kiosk credentials are invalid.",
        );
      }
      const services = await persistence.serviceDefinitionRepository.listActive();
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
      const facility = await authorizeKiosk(
        persistence,
        request.body.trackerToken,
        request.body.facilityId,
      );
      if (!facility) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The kiosk credentials are invalid.",
        );
      }
      const tokenHash = createHash("sha256").update(request.body.badgeToken).digest("hex");
      const client = await persistence.clientBadgeRepository.findActiveByTokenHash(tokenHash);
      if (!client || !client.roles.includes("client")) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "That client badge could not be verified.",
        );
      }
      const currentVisit = await persistence.visitRepository.getInProgressForClient(client.id);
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
      const result = await persistence.visitRepository.startClientKioskVisit({
        clientId: session.clientId,
        facilityId: session.facilityId,
        occurredAt: request.body.occurredAt,
        legacyId: request.body.legacyId,
        customFields: request.body.customFields,
        administrations: request.body.administrations,
        now: new Date().toISOString(),
      });
      if (result.kind === "invalid-session") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The client session is no longer valid.",
        );
      }
      if (result.kind === "already-in-progress") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          409,
          "This client already has a visit in progress.",
        );
      }
      if (result.kind === "invalid-services") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          400,
          "Choose active services for this visit.",
        );
      }
      return reply.header("cache-control", "no-store").send({
        visit: result.visit,
        sessionToken: signTimeTrackerToken(
          {
            purpose: "client-session",
            facilityId: session.facilityId,
            clientId: session.clientId,
            action: "complete-visit",
            visitId: result.visit.id,
          },
          clientSessionLifetimeSeconds,
        ),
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
      const result = await persistence.visitRepository.completeClientKioskVisit({
        clientId: session.clientId,
        facilityId: session.facilityId,
        visitId: session.visitId,
        completedAt,
      });
      if (result.kind === "invalid-session") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The client session is no longer valid.",
        );
      }
      if (result.kind === "not-in-progress") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          409,
          "This visit is no longer in progress.",
        );
      }
      return reply
        .header("cache-control", "no-store")
        .send({ visitId: result.visitId, completedAt });
    },
  );
}

async function authorizeKiosk(persistence: Persistence, token: string, facilityId: string) {
  const claims = verifyTimeTrackerToken(token, "tracker");
  if (!claims || claims.facilityId !== facilityId) {
    return null;
  }
  return persistence.facilityRepository.getActive(claims.facilityId);
}
