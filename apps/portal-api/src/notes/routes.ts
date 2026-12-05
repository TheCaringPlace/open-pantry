import { randomUUID } from "node:crypto";
import {
  noteInputSchema,
  noteSchema,
  problemDetailsSchema,
  type NoteEntityType,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import { z } from "zod";
import type { PantryAuth } from "../auth/auth.js";
import {
  accessPreHandler,
  authenticatedPreHandler,
  type AuthenticatedContext,
} from "../auth/routes.js";
import { hasResourceAccess } from "../auth/resource-access.js";
import type { SettingsStore } from "../settings/settings-store.js";

const entityParamsSchema = z.object({ entityId: z.string().min(1) }).strict();
const noteParamsSchema = z.object({ noteId: z.string().min(1) }).strict();

type NoteRow = {
  id: string;
  note: string;
  personId: string | null;
  visitId: string | null;
  campaignId: string | null;
  donationId: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedBy: string | null;
  updatedAt: string;
};

export function registerNoteRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const { db, pool } = persistence;
  const authenticate = authenticatedPreHandler(auth, pool, settings);
  const readPeople = accessPreHandler(auth, pool, settings, [
    "readContent",
    "manageOperations",
    "manageFundraising",
  ]);
  const readVisits = accessPreHandler(auth, pool, settings, "readContent");
  const readCampaigns = accessPreHandler(auth, pool, settings, "manageFundraising");
  const readDonations = accessPreHandler(auth, pool, settings, "manageFundraising");

  for (const [entityType, entityPath, entityColumn, preHandler] of [
    ["person", "people", "personId", readPeople],
    ["visit", "visits", "visitId", readVisits],
    ["campaign", "campaigns", "campaignId", readCampaigns],
    ["donation", "donations", "donationId", readDonations],
  ] as const) {
    app.get(
      `/${entityPath}/:entityId/notes`,
      {
        schema: {
          tags: ["notes"],
          params: entityParamsSchema,
          response: { 200: z.array(noteSchema), 404: problemDetailsSchema },
        },
        preHandler,
      },
      async (request, reply) => {
        if (!(await entityExists(db, entityType, request.params.entityId))) {
          return sendProblem(reply, 404, `The requested ${entityType} was not found.`);
        }
        const rows = await db
          .selectFrom("notes")
          .selectAll()
          .where(entityColumn, "=", request.params.entityId)
          .orderBy("createdAt", "desc")
          .orderBy("id", "desc")
          .execute();
        const actor = request.pantryAuthContext!;
        return rows.map((row) => serializeNote(row, entityType, actor.user.id, actor.roles));
      },
    );

    app.post(
      `/${entityPath}/:entityId/notes`,
      {
        schema: {
          tags: ["notes"],
          params: entityParamsSchema,
          body: noteInputSchema,
          response: { 201: noteSchema, 404: problemDetailsSchema },
        },
        // Adding a note requires read access to the entity, not permission to change it.
        preHandler,
      },
      async (request, reply) => {
        if (!(await entityExists(db, entityType, request.params.entityId))) {
          return sendProblem(reply, 404, `The requested ${entityType} was not found.`);
        }
        const actorId = request.pantryAuthContext!.user.id;
        const now = new Date().toISOString();
        const row = await db
          .insertInto("notes")
          .values({
            id: randomUUID(),
            note: request.body.note,
            personId: entityType === "person" ? request.params.entityId : null,
            visitId: entityType === "visit" ? request.params.entityId : null,
            campaignId: entityType === "campaign" ? request.params.entityId : null,
            donationId: entityType === "donation" ? request.params.entityId : null,
            createdBy: actorId,
            createdAt: now,
            updatedBy: actorId,
            updatedAt: now,
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        return reply
          .code(201)
          .send(serializeNote(row, entityType, actorId, request.pantryAuthContext!.roles));
      },
    );
  }

  app.patch(
    "/notes/:noteId",
    {
      schema: {
        tags: ["notes"],
        params: noteParamsSchema,
        body: noteInputSchema,
        response: {
          200: noteSchema,
          403: problemDetailsSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      const current = await db
        .selectFrom("notes")
        .selectAll()
        .where("id", "=", request.params.noteId)
        .executeTakeFirst();
      if (!current) {
        return sendProblem(reply, 404, "The requested note was not found.");
      }
      const entityType = getEntityType(current);
      const actor = request.pantryAuthContext!;
      if (!canAccessNote(actor, current, entityType)) {
        return sendProblem(
          reply,
          403,
          "Only the note author or an administrator can edit this note.",
        );
      }
      const row = await db
        .updateTable("notes")
        .set({
          note: request.body.note,
          updatedBy: actor.user.id,
          updatedAt: new Date().toISOString(),
        })
        .where("id", "=", request.params.noteId)
        .returningAll()
        .executeTakeFirstOrThrow();
      return serializeNote(row, entityType, actor.user.id, actor.roles);
    },
  );

  app.delete(
    "/notes/:noteId",
    {
      schema: {
        tags: ["notes"],
        params: noteParamsSchema,
        response: { 204: z.null(), 403: problemDetailsSchema, 404: problemDetailsSchema },
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      const current = await db
        .selectFrom("notes")
        .selectAll()
        .where("id", "=", request.params.noteId)
        .executeTakeFirst();
      if (!current) {
        return sendProblem(reply, 404, "The requested note was not found.");
      }
      const entityType = getEntityType(current);
      if (!canAccessNote(request.pantryAuthContext!, current, entityType)) {
        return sendProblem(
          reply,
          403,
          "Only the note author or an administrator can delete this note.",
        );
      }
      await db.deleteFrom("notes").where("id", "=", request.params.noteId).execute();
      return reply.code(204).send(null);
    },
  );
}

async function entityExists(
  db: Persistence["db"],
  entityType: NoteEntityType,
  entityId: string,
): Promise<boolean> {
  switch (entityType) {
    case "person":
      return Boolean(
        await db.selectFrom("people").select("id").where("id", "=", entityId).executeTakeFirst(),
      );
    case "visit":
      return Boolean(
        await db.selectFrom("visits").select("id").where("id", "=", entityId).executeTakeFirst(),
      );
    case "campaign":
      return Boolean(
        await db.selectFrom("campaigns").select("id").where("id", "=", entityId).executeTakeFirst(),
      );
    case "donation":
      return Boolean(
        await db.selectFrom("donations").select("id").where("id", "=", entityId).executeTakeFirst(),
      );
  }
  return false;
}

function getEntityType(note: NoteRow): NoteEntityType {
  if (note.personId) {
    return "person";
  }
  if (note.visitId) {
    return "visit";
  }
  if (note.campaignId) {
    return "campaign";
  }
  return "donation";
}

function canAccessNote(actor: AuthenticatedContext, note: NoteRow, entityType: NoteEntityType) {
  return (
    (actor.roles.includes("admin") || note.createdBy === actor.user.id) &&
    hasResourceAccess(actor.access, entityType, "GET")
  );
}

function serializeNote(row: NoteRow, entityType: NoteEntityType, actorId: string, roles: string[]) {
  return noteSchema.parse({
    id: row.id,
    note: row.note,
    entityType,
    entityId: {
      person: row.personId,
      visit: row.visitId,
      campaign: row.campaignId,
      donation: row.donationId,
    }[entityType],
    createdBy: row.createdBy,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedBy: row.updatedBy,
    updatedAt: new Date(row.updatedAt).toISOString(),
    canModify: roles.includes("admin") || row.createdBy === actorId,
  });
}
