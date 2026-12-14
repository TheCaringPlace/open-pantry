import type { FastifyReply } from "fastify";
import {
  problemDetailsSchema,
  type volunteerBadgeIssueResponseSchema,
} from "@thecaringplace/open-pantry-contracts";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import { z } from "zod";
import type { accessPreHandler } from "../auth/routes.js";
import { toISOString } from "../date-time.js";
import { decryptBadgeToken } from "./badge-credentials.js";

export function sendBadgeKeyUnavailable(reply: FastifyReply) {
  return sendProblem(
    reply.header("cache-control", "no-store"),
    503,
    "Badge encryption is not configured.",
  );
}

export function registerBadgePrintRoute(
  app: PantryFastifyInstance,
  path: string,
  authorize: ReturnType<typeof accessPreHandler>,
  encryptionKey: string | undefined,
  findActiveBadge: (
    id: string,
  ) => Promise<{ createdAt: string; tokenCiphertext: string } | undefined>,
  responseSchema: typeof volunteerBadgeIssueResponseSchema,
): void {
  app.get(
    path,
    {
      schema: {
        tags: ["people"],
        params: z.object({ id: z.string().min(1) }),
        response: { 200: responseSchema, 404: problemDetailsSchema, 503: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store");
      if (!encryptionKey) {
        return sendBadgeKeyUnavailable(reply);
      }
      const badge = await findActiveBadge(request.params.id);
      if (!badge) {
        return sendProblem(reply, 404, "No active badge was found to print.");
      }
      return reply.send({
        token: decryptBadgeToken(encryptionKey, badge.tokenCiphertext),
        createdAt: toISOString(badge.createdAt),
      });
    },
  );
}
