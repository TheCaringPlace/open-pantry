import {
  clientBadgeIssueResponseSchema,
  clientBadgeStatusResponseSchema,
  problemDetailsSchema,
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

export function registerClientBadgeRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
  encryptionKey = config.badgeEncryptionKey,
): void {
  const { clientBadgeRepository } = persistence;
  const authorize = accessPreHandler(auth, persistence, settings, "manageOperations");

  app.get(
    "/people/:id/badges/client",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        response: { 200: clientBadgeStatusResponseSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const client = await clientBadgeRepository.getClient(request.params.id);
      if (!client) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          404,
          "The requested client was not found.",
        );
      }
      const badge = await clientBadgeRepository.getActive(client.id);
      return reply.header("cache-control", "no-store").send({
        active: Boolean(badge),
        createdAt: badge ? toISOString(badge.createdAt) : null,
      });
    },
  );

  registerBadgePrintRoute(
    app,
    "/people/:id/badges/client/print",
    authorize,
    encryptionKey,
    async (id) => {
      const client = await clientBadgeRepository.getClient(id);
      return client ? clientBadgeRepository.getActive(client.id) : undefined;
    },
    clientBadgeIssueResponseSchema,
  );

  app.post(
    "/people/:id/badges/client",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        response: {
          201: clientBadgeIssueResponseSchema,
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
      const issued = await clientBadgeRepository.issue(request.params.id, badge, now);
      if (!issued) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          404,
          "The requested client was not found.",
        );
      }
      return reply.code(201).header("cache-control", "no-store").send({ token, createdAt: now });
    },
  );

  app.delete(
    "/people/:id/badges/client",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const revoked = await clientBadgeRepository.revoke(
        request.params.id,
        new Date().toISOString(),
      );
      if (!revoked) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          404,
          "The requested client was not found.",
        );
      }
      return reply.header("cache-control", "no-store").code(204).send(null);
    },
  );
}
