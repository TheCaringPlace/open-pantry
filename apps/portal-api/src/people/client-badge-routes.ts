import { createHash, randomInt, randomUUID } from "node:crypto";
import {
  clientBadgeIssueResponseSchema,
  clientBadgeStatusResponseSchema,
  problemDetailsSchema,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import { z } from "zod";
import type { PantryAuth } from "../auth/auth.js";
import { accessPreHandler } from "../auth/routes.js";
import { toISOString } from "../date-time.js";
import type { SettingsStore } from "../settings/settings-store.js";

const idParams = z.object({ id: z.string().min(1) }).strict();

export function registerClientBadgeRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const { clientBadgeRepository } = persistence;
  const authorize = accessPreHandler(auth, persistence, settings, "manageOperations");

  app.get(
    "/people/:id/client-badge",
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

  app.post(
    "/people/:id/client-badge",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        response: { 201: clientBadgeIssueResponseSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const token = Array.from({ length: 24 }, () => randomInt(0, 10)).join("");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      const now = new Date().toISOString();
      const issued = await clientBadgeRepository.issue(
        request.params.id,
        tokenHash,
        randomUUID(),
        now,
      );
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
    "/people/:id/client-badge",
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
