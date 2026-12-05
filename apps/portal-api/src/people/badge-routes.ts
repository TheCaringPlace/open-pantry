import { createHash, randomInt, randomUUID } from "node:crypto";
import {
  problemDetailsSchema,
  volunteerBadgeIssueResponseSchema,
  volunteerBadgeStatusResponseSchema,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import { z } from "zod";
import type { PantryAuth } from "../auth/auth.js";
import { accessPreHandler } from "../auth/routes.js";
import type { SettingsStore } from "../settings/settings-store.js";

const idParams = z.object({ id: z.string().min(1) }).strict();

export function registerVolunteerBadgeRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const { db, pool } = persistence;
  const authorize = accessPreHandler(auth, pool, settings, "manageOperations");

  app.get(
    "/people/:id/badge",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        response: { 200: volunteerBadgeStatusResponseSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const person = await db
        .selectFrom("people")
        .select(["id", "roles"])
        .where("id", "=", request.params.id)
        .executeTakeFirst();
      if (!person?.roles.includes("volunteer")) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          404,
          "The requested volunteer was not found.",
        );
      }
      const badge = await db
        .selectFrom("volunteerBadges")
        .select("createdAt")
        .where("personId", "=", person.id)
        .where("revokedAt", "is", null)
        .executeTakeFirst();
      return reply.header("cache-control", "no-store").send({
        active: Boolean(badge),
        createdAt: badge ? toISOString(badge.createdAt) : null,
      });
    },
  );

  app.post(
    "/people/:id/badge",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        response: {
          201: volunteerBadgeIssueResponseSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      // Decimal tokens let Code 128 use compact Code Set C with about 80 bits of entropy.
      const token = Array.from({ length: 24 }, () => randomInt(0, 10)).join("");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      const now = new Date().toISOString();
      const issued = await db.transaction().execute(async (transaction) => {
        const lockedPerson = await transaction
          .selectFrom("people")
          .select(["id", "roles", "status"])
          .where("id", "=", request.params.id)
          .forUpdate()
          .executeTakeFirst();
        if (!lockedPerson?.roles.includes("volunteer") || lockedPerson.status !== "active") {
          return false;
        }
        await transaction
          .updateTable("volunteerBadges")
          .set({ revokedAt: now })
          .where("personId", "=", lockedPerson.id)
          .where("revokedAt", "is", null)
          .execute();
        await transaction
          .insertInto("volunteerBadges")
          .values({
            id: randomUUID(),
            personId: lockedPerson.id,
            tokenHash,
            createdAt: now,
            revokedAt: null,
          })
          .execute();
        return true;
      });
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
    "/people/:id/badge",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const person = await db
        .selectFrom("people")
        .select(["id", "roles"])
        .where("id", "=", request.params.id)
        .executeTakeFirst();
      if (!person?.roles.includes("volunteer")) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          404,
          "The requested volunteer was not found.",
        );
      }
      await db
        .updateTable("volunteerBadges")
        .set({ revokedAt: new Date().toISOString() })
        .where("personId", "=", person.id)
        .where("revokedAt", "is", null)
        .execute();
      return reply.header("cache-control", "no-store").code(204).send(null);
    },
  );
}

function toISOString(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
