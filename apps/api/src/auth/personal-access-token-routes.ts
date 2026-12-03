import { randomBytes, randomUUID } from "node:crypto";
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
import { hashPersonalAccessToken } from "./personal-access-token-crypto.js";
import type { PantryFastifyInstance } from "../http/fastify.js";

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
      const { rows } = await persistence.pool.query<{
        id: string;
        name: string;
        createdAt: Date | string;
        expiresAt: Date | string;
        lastUsedAt: Date | string | null;
      }>(
        `select id, name, "createdAt", "expiresAt", "lastUsedAt"
         from "personalAccessTokens"
         where "userId" = $1 and "revokedAt" is null and "expiresAt" > now()
         order by "createdAt" desc`,
        [request.pantryAuthContext!.user.id],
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
      const userId = request.pantryAuthContext!.user.id;
      const count = await persistence.pool.query<{ count: number }>(
        `select count(*)::int as count
         from "personalAccessTokens"
         where "userId" = $1 and "revokedAt" is null and "expiresAt" > now()`,
        [userId],
      );
      if ((count.rows[0]?.count ?? 0) >= MAX_ACTIVE_TOKENS) {
        return reply.code(409).send({
          type: "about:blank",
          title: "Conflict",
          status: 409,
          detail: `You can have at most ${MAX_ACTIVE_TOKENS} active personal access tokens.`,
        });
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
      await persistence.pool.query(
        `insert into "personalAccessTokens"
           (id, "userId", name, "tokenHash", "createdAt", "expiresAt")
         values ($1, $2, $3, $4, $5, $6)`,
        [
          tokenRecord.id,
          userId,
          tokenRecord.name,
          hashPersonalAccessToken(token),
          tokenRecord.createdAt,
          tokenRecord.expiresAt,
        ],
      );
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
      const result = await persistence.pool.query(
        `update "personalAccessTokens"
         set "revokedAt" = now()
         where id = $1 and "userId" = $2 and "revokedAt" is null
         returning id`,
        [request.params.id, request.pantryAuthContext!.user.id],
      );
      if (result.rowCount !== 1) {
        return reply.code(404).send({
          type: "about:blank",
          title: "Not Found",
          status: 404,
          detail: "The personal access token was not found.",
        });
      }
      return { deleted: true as const };
    },
  );
}

function toISOString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
