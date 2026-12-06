import { requirePantryAuthContext } from "../auth/auth-context.js";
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
import { hasPermission, type PermissionContext } from "../auth/permissions.js";
import { hasResourceAccess } from "../auth/resource-access.js";
import { getPersonById } from "../people/routes.js";
import type { SettingsStore } from "../settings/settings-store.js";
import { loadVisits } from "../visits/routes.js";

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
  const authenticate = authenticatedPreHandler(auth, persistence, settings);
  const readPeople = accessPreHandler(auth, persistence, settings, [
    "readContent",
    "manageOperations",
    "manageFundraising",
  ]);
  const readVisits = accessPreHandler(auth, persistence, settings, "readContent");
  const readCampaigns = accessPreHandler(auth, persistence, settings, "manageFundraising");
  const readDonations = accessPreHandler(auth, persistence, settings, "manageFundraising");

  for (const [entityType, entityPath, preHandler] of [
    ["person", "people", readPeople],
    ["visit", "visits", readVisits],
    ["campaign", "campaigns", readCampaigns],
    ["donation", "donations", readDonations],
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
        const actor = requirePantryAuthContext(request);
        if (!(await entityExists(persistence, entityType, request.params.entityId, actor))) {
          return sendProblem(reply, 404, `The requested ${entityType} was not found.`);
        }
        const rows = await persistence.noteRepository.listByEntity(
          entityType,
          request.params.entityId,
        );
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
        const actor = requirePantryAuthContext(request);
        if (!(await entityExists(persistence, entityType, request.params.entityId, actor))) {
          return sendProblem(reply, 404, `The requested ${entityType} was not found.`);
        }
        const actorId = actor.user.id;
        const now = new Date().toISOString();
        const row = await persistence.noteRepository.create({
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
        });
        return reply.code(201).send(serializeNote(row, entityType, actorId, actor.roles));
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
      const current = await persistence.noteRepository.getById(request.params.noteId);
      if (!current) {
        return sendProblem(reply, 404, "The requested note was not found.");
      }
      const entityType = getEntityType(current);
      const actor = requirePantryAuthContext(request);
      if (!(await canAccessNote(persistence, actor, current, entityType))) {
        return sendProblem(
          reply,
          403,
          "Only the note author or an administrator can edit this note.",
        );
      }
      const row = await persistence.noteRepository.update(request.params.noteId, {
        note: request.body.note,
        updatedBy: actor.user.id,
        updatedAt: new Date().toISOString(),
      });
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
      const current = await persistence.noteRepository.getById(request.params.noteId);
      if (!current) {
        return sendProblem(reply, 404, "The requested note was not found.");
      }
      const entityType = getEntityType(current);
      if (
        !(await canAccessNote(persistence, requirePantryAuthContext(request), current, entityType))
      ) {
        return sendProblem(
          reply,
          403,
          "Only the note author or an administrator can delete this note.",
        );
      }
      await persistence.noteRepository.delete(request.params.noteId);
      return reply.code(204).send(null);
    },
  );
}

async function entityExists(
  persistence: Persistence,
  entityType: NoteEntityType,
  entityId: string,
  context: PermissionContext,
): Promise<boolean> {
  switch (entityType) {
    case "person":
      return Boolean(
        await getPersonById(
          persistence,
          entityId,
          hasPermission(context, "manageOperations"),
          hasPermission(context, "readContent"),
          hasPermission(context, "manageFundraising"),
        ),
      );
    case "visit":
      return (await loadVisits(persistence, [entityId])).length > 0;
    case "campaign":
      return Boolean(await persistence.campaignRepository.getNameById(entityId));
    case "donation":
      return Boolean(await persistence.donationRepository.getByIdWithDonor(entityId));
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

async function canAccessNote(
  persistence: Persistence,
  actor: AuthenticatedContext,
  note: NoteRow,
  entityType: NoteEntityType,
) {
  if (
    !(actor.roles.includes("admin") || note.createdBy === actor.user.id) ||
    !hasResourceAccess(actor.access, entityType, "GET")
  ) {
    return false;
  }

  const entityId = getEntityId(note, entityType);
  return entityId !== null && entityExists(persistence, entityType, entityId, actor);
}

function getEntityId(note: NoteRow, entityType: NoteEntityType): string | null {
  return {
    person: note.personId,
    visit: note.visitId,
    campaign: note.campaignId,
    donation: note.donationId,
  }[entityType];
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
