import type { FastifyReply } from "fastify";
import {
  problemDetailsSchema,
  volunteerBadgeIssueResponseSchema,
  volunteerBadgeStatusResponseSchema,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import { z } from "zod";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import { accessPreHandler } from "../auth/routes.js";
import { toISOString } from "../date-time.js";
import type { SettingsStore } from "../settings/settings-store.js";
import { createBadgeCredential } from "./badge-credentials.js";
import { registerBadgePrintRoute, sendBadgeKeyUnavailable } from "./badge-print-route.js";

const idParams = z.object({ id: z.string().min(1) });

export function registerVolunteerBadgeRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
  encryptionKey = config.badgeEncryptionKey,
): void {
  const authorize = accessPreHandler(auth, persistence, settings, "manageOperations");

  app.get(
    "/people/:id/badges/volunteer",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        response: { 200: volunteerBadgeStatusResponseSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const person = await findVolunteerForBadge(persistence, request.params.id);
      if (!person) {
        return sendVolunteerNotFound(reply);
      }
      const badge = await persistence.volunteerBadgeRepository.getActive(person.id);
      return reply.header("cache-control", "no-store").send({
        active: Boolean(badge),
        createdAt: badge ? toISOString(badge.createdAt) : null,
      });
    },
  );

  registerBadgePrintRoute(
    app,
    "/people/:id/badges/volunteer/print",
    authorize,
    encryptionKey,
    async (id) => {
      const person = await findVolunteerForBadge(persistence, id);
      return person?.status === "active"
        ? persistence.volunteerBadgeRepository.getActive(person.id)
        : undefined;
    },
    volunteerBadgeIssueResponseSchema,
  );

  app.post(
    "/people/:id/badges/volunteer",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        response: {
          201: volunteerBadgeIssueResponseSchema,
          404: problemDetailsSchema,
          503: problemDetailsSchema,
        },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      if (!encryptionKey) {
        return sendBadgeKeyUnavailable(reply);
      }
      const { token, badge } = createBadgeCredential(encryptionKey);
      const now = new Date().toISOString();
      const issued = await persistence.volunteerBadgeRepository.issue(
        request.params.id,
        badge,
        now,
      );
      if (!issued) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          404,
          "The requested active volunteer was not found.",
        );
      }

      return reply.code(201).header("cache-control", "no-store").send({ token, createdAt: now });
    },
  );

  app.delete(
    "/people/:id/badges/volunteer",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const person = await findVolunteerForBadge(persistence, request.params.id);
      if (!person) {
        return sendVolunteerNotFound(reply);
      }
      await persistence.volunteerBadgeRepository.revoke(person.id, new Date().toISOString());
      return reply.header("cache-control", "no-store").code(204).send(null);
    },
  );
}

async function findVolunteerForBadge(persistence: Persistence, personId: string) {
  const person = await persistence.peopleRepository.getVolunteerBadgeEligible(personId);
  return person?.roles.includes("volunteer") ? person : undefined;
}

function sendVolunteerNotFound(reply: FastifyReply) {
  return sendProblem(
    reply.header("cache-control", "no-store"),
    404,
    "The requested volunteer was not found.",
  );
}
