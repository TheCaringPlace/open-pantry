import { requirePantryAuthContext } from "../auth/auth-context.js";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  personalAccessTokenCreateSchema,
  personalAccessTokenCreatedSchema,
  personalAccessTokenDeleteSchema,
  personalAccessTokenListSchema,
  problemDetailsSchema,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";

const MAX_ACTIVE_TOKENS = 10;
const tokenIdParamsSchema = z.object({ id: z.uuid() });

export function registerPersonalAccessTokenRoutes(
  app: PantryFastifyInstance,
  persistence: Persistence,
  authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>,
): void {
  app.get(
    "/personal-access-tokens",
    {
      schema: {
        tags: ["personal access tokens"],
        summary: "List the signed-in user's personal access tokens",
        response: { 200: personalAccessTokenListSchema },
      },
      preHandler: authenticate,
    },
    async (request) => {
      const rows = await persistence.personalAccessTokenRepository.list(
        requirePantryAuthContext(request).user.id,
      );
      return {
        tokens: rows.map((token) => ({
          ...token,
          createdAt: toISOString(token.createdAt),
          expiresAt: toISOString(token.expiresAt),
          lastUsedAt: token.lastUsedAt === null ? null : toISOString(token.lastUsedAt),
        })),
      };
    },
  );

  app.post(
    "/personal-access-tokens",
    {
      schema: {
        tags: ["personal access tokens"],
        summary: "Create a personal access token",
        body: personalAccessTokenCreateSchema,
        response: {
          201: personalAccessTokenCreatedSchema,
          400: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      const userId = requirePantryAuthContext(request).user.id;
      if (
        (await persistence.personalAccessTokenRepository.countActive(userId)) >= MAX_ACTIVE_TOKENS
      ) {
        return sendProblem(
          reply,
          409,
          `You can have at most ${MAX_ACTIVE_TOKENS} active personal access tokens.`,
        );
      }

      const token = `pat_${randomBytes(32).toString("base64url")}`;
      const createdAt = new Date();
      const expiresAt = new Date(createdAt.getTime() + request.body.expiresInDays * 86_400_000);
      const tokenRecord = {
        id: randomUUID(),
        name: request.body.name,
        createdAt: createdAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
        lastUsedAt: null,
      };
      await persistence.personalAccessTokenRepository.create({
        id: tokenRecord.id,
        userId,
        name: tokenRecord.name,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        createdAt: tokenRecord.createdAt,
        expiresAt: tokenRecord.expiresAt,
      });
      return reply.code(201).send({ ...tokenRecord, token });
    },
  );

  app.delete(
    "/personal-access-tokens/:id",
    {
      schema: {
        tags: ["personal access tokens"],
        summary: "Revoke one of the signed-in user's personal access tokens",
        params: tokenIdParamsSchema,
        response: {
          200: personalAccessTokenDeleteSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      const result = await persistence.personalAccessTokenRepository.revoke(
        request.params.id,
        requirePantryAuthContext(request).user.id,
      );
      if (result.rowCount !== 1) {
        return sendProblem(reply, 404, "The personal access token was not found.");
      }
      return { deleted: true as const };
    },
  );
}

function toISOString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
