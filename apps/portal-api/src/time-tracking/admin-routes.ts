import { requirePantryAuthContext } from "../auth/auth-context.js";
import { randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";
import {
  problemDetailsSchema,
  timeEntryCreateSchema,
  timeEntryDetailSchema,
  timeEntryDetailPatchSchema,
  timeEntryListQuerySchema,
  timeEntryListResponseSchema,
  timeEntrySchema,
  timeEntryTotalResponseSchema,
  timeEntryTotalQuerySchema,
  formatName,
  DEFAULT_PAGE_SIZE,
  roundTimeEntryDuration,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import { z } from "zod";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import { hasPermission } from "../auth/permissions.js";
import {
  authenticatedPreHandler,
  contentAccessPreHandler,
  resourceAccessPreHandler,
} from "../auth/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { SettingsStore } from "../settings/settings-store.js";

const idParams = z.object({ id: z.string().min(1) });
const timeEntryCursorSchema = z.object({
  id: z.string().min(1),
  clockedOutAt: z.string().nullable(),
});

export function registerTimeEntryAdminRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const authorize = contentAccessPreHandler(auth, persistence, settings);
  const authenticate = authenticatedPreHandler(auth, persistence, settings);

  app.get(
    "/me/time-entries/total",
    {
      schema: {
        tags: ["time-entries"],
        response: { 200: timeEntryTotalResponseSchema },
      },
      preHandler: authenticate,
    },
    async (request) => {
      const personId =
        (await linkedVolunteerId(persistence, requirePantryAuthContext(request).user.id)) ?? "";
      const result = await persistence.timeEntryRepository.totalHours(personId);
      return { totalHours: Number(result?.totalHours ?? 0) };
    },
  );

  app.get(
    "/time-entries/total",
    {
      schema: {
        tags: ["time-entries"],
        querystring: timeEntryTotalQuerySchema,
        response: { 200: timeEntryTotalResponseSchema, 403: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const { personId } = request.query;
      const context = requirePantryAuthContext(request);
      const ownVolunteerId = await linkedVolunteerId(persistence, context.user.id);
      if (personId !== ownVolunteerId && !hasPermission(context, "manageUsers")) {
        return sendProblem(
          reply,
          403,
          "User management access is required to view another volunteer's total hours.",
        );
      }
      const result = await persistence.timeEntryRepository.totalHours(personId);
      return { totalHours: Number(result?.totalHours ?? 0) };
    },
  );

  app.get(
    "/me/time-entries",
    {
      schema: {
        tags: ["time-entries"],
        querystring: timeEntryListQuerySchema,
        response: { 200: timeEntryListResponseSchema },
      },
      preHandler: authenticate,
    },
    async (request) => {
      const { cursor, search } = request.query;
      const pageSize = request.query.pageSize ?? DEFAULT_PAGE_SIZE;
      const after = cursor ? decodeTimeEntryCursor(cursor) : undefined;
      const personId =
        (await linkedVolunteerId(persistence, requirePantryAuthContext(request).user.id)) ?? "";
      const rows = await persistence.timeEntryRepository.list({
        personId,
        pageSize,
        cursor: after,
        search,
        filters: request.query.filters,
      });
      return buildTimeEntryPage(rows, pageSize);
    },
  );

  app.post(
    "/me/time-entries",
    {
      schema: {
        tags: ["time-entries"],
        body: timeEntryCreateSchema,
        response: {
          201: timeEntrySchema,
          400: problemDetailsSchema,
          403: problemDetailsSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      const actorId = requirePantryAuthContext(request).user.id;
      const personId = await linkedVolunteerId(persistence, actorId);
      if (!personId) {
        return sendProblem(reply, 404, "Your account is not associated with a volunteer record.");
      }
      if (request.body.personId !== personId) {
        return sendProblem(
          reply,
          403,
          "You can only create time entries for your own volunteer record.",
        );
      }
      const now = new Date().toISOString();
      const entry = {
        ...request.body,
        id: randomUUID(),
        loggedTime:
          request.body.loggedTime ??
          roundTimeEntryDuration(request.body.clockedInAt, request.body.clockedOutAt),
        createdBy: actorId,
        createdAt: now,
        updatedBy: actorId,
        updatedAt: now,
      };
      const result = await persistence.timeEntryRepository.create(entry);
      if (result.status === "invalid-volunteer") {
        return sendProblem(
          reply,
          400,
          "Choose a person with the volunteer role for this time entry.",
        );
      }
      return reply.code(201).send(entry);
    },
  );

  app.get(
    "/me/time-entries/:id",
    {
      schema: {
        tags: ["time-entries"],
        params: idParams,
        response: { 200: timeEntrySchema, 404: problemDetailsSchema },
      },
      preHandler: resourceAccessPreHandler(auth, persistence, settings, "myTimeEntry"),
    },
    async (request, reply) => {
      const entry = await getTimeEntryById(
        persistence,
        request.params.id,
        requirePantryAuthContext(request).user.id,
        "self",
        false,
      );
      return entry ?? sendProblem(reply, 404, "The requested time entry was not found.");
    },
  );

  app.patch(
    "/me/time-entries/:id",
    {
      schema: {
        tags: ["time-entries"],
        params: idParams,
        body: timeEntryDetailPatchSchema,
        response: { 200: timeEntrySchema, 403: problemDetailsSchema, 404: problemDetailsSchema },
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      const actorId = requirePantryAuthContext(request).user.id;
      const personId = await linkedVolunteerId(persistence, actorId);
      if (!personId) {
        return sendProblem(reply, 404, "Your account is not associated with a volunteer record.");
      }
      if (request.body.personId && request.body.personId !== personId) {
        return sendProblem(reply, 403, "You can only assign entries to your own volunteer record.");
      }
      const existing = await persistence.timeEntryRepository.getForPerson(
        request.params.id,
        personId,
      );
      if (!existing) {
        return sendProblem(reply, 404, "The requested time entry was not found.");
      }
      const input = timeEntryDetailSchema.parse({ ...existing, ...request.body, personId });
      const updated = await persistence.timeEntryRepository.update(request.params.id, {
        ...input,
        loggedTime:
          request.body.loggedTime ?? roundTimeEntryDuration(input.clockedInAt, input.clockedOutAt),
        updatedBy: actorId,
        updatedAt: new Date().toISOString(),
      });
      if (!updated) {
        return sendProblem(reply, 404, "The requested time entry was not found.");
      }
      return updated;
    },
  );

  app.delete(
    "/me/time-entries/:id",
    {
      schema: {
        tags: ["time-entries"],
        params: idParams,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      const personId = await linkedVolunteerId(
        persistence,
        requirePantryAuthContext(request).user.id,
      );
      const result = await persistence.timeEntryRepository.delete(
        request.params.id,
        personId ?? "",
      );
      return Number(result.numDeletedRows)
        ? reply.code(204).send(null)
        : sendProblem(reply, 404, "The requested time entry was not found.");
    },
  );

  app.get(
    "/time-entries",
    {
      schema: {
        tags: ["time-entries"],
        querystring: timeEntryListQuerySchema,
        response: { 200: timeEntryListResponseSchema, 403: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const { cursor, search, personId } = request.query;
      const pageSize = request.query.pageSize ?? DEFAULT_PAGE_SIZE;
      const after = cursor ? decodeTimeEntryCursor(cursor) : undefined;
      const context = requirePantryAuthContext(request);
      const canReadAllEntries = hasPermission(context, "manageUsers");
      const ownVolunteerId = await linkedVolunteerId(persistence, context.user.id);
      if (personId && !canReadAllEntries && personId !== ownVolunteerId) {
        return sendProblem(
          reply,
          403,
          "User management access is required to view other users' entries.",
        );
      }
      const filterPersonId = canReadAllEntries ? personId : (ownVolunteerId ?? "");
      const rows = await persistence.timeEntryRepository.list({
        ...(filterPersonId === undefined ? {} : { personId: filterPersonId }),
        pageSize,
        cursor: after,
        search,
        filters: request.query.filters,
      });
      return buildTimeEntryPage(rows, pageSize);
    },
  );

  app.post(
    "/time-entries",
    {
      schema: {
        tags: ["time-entries"],
        body: timeEntryCreateSchema,
        response: { 201: timeEntrySchema, 400: problemDetailsSchema, 403: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const actor = requirePantryAuthContext(request).user.id;
      const now = new Date().toISOString();
      const input = request.body;
      const ownVolunteerId = await linkedVolunteerId(persistence, actor);
      if (
        input.personId !== ownVolunteerId &&
        !hasPermission(request.pantryAuthContext, "manageUsers")
      ) {
        return sendProblem(
          reply,
          403,
          "User management access is required to create entries for other volunteers.",
        );
      }
      const row = {
        ...input,
        id: randomUUID(),
        loggedTime:
          input.loggedTime ?? roundTimeEntryDuration(input.clockedInAt, input.clockedOutAt),
        createdBy: actor,
        createdAt: now,
        updatedBy: actor,
        updatedAt: now,
      };
      const result = await persistence.timeEntryRepository.create(row);
      if (result.status === "invalid-volunteer") {
        return sendProblem(
          reply,
          400,
          "Choose a person with the volunteer role for this time entry.",
        );
      }
      return reply.code(201).send(row);
    },
  );

  app.get(
    "/time-entries/:id",
    {
      schema: {
        tags: ["time-entries"],
        params: idParams,
        response: { 200: timeEntrySchema, 404: problemDetailsSchema },
      },
      preHandler: resourceAccessPreHandler(auth, persistence, settings, "timeEntry"),
    },
    async (request, reply) => {
      const context = requirePantryAuthContext(request);
      const row = await getTimeEntryById(
        persistence,
        request.params.id,
        context.user.id,
        "admin",
        hasPermission(context, "manageUsers"),
      );
      return row ?? sendProblem(reply, 404, "The requested time entry was not found.");
    },
  );

  app.patch(
    "/time-entries/:id",
    {
      schema: {
        tags: ["time-entries"],
        params: idParams,
        body: timeEntryCreateSchema,
        response: { 200: timeEntrySchema, 403: problemDetailsSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const input = request.body;
      const context = requirePantryAuthContext(request);
      const ownVolunteerId = await linkedVolunteerId(persistence, context.user.id);
      if (input.personId !== ownVolunteerId && !hasPermission(context, "manageUsers")) {
        return sendProblem(
          reply,
          403,
          "User management access is required to assign entries to other volunteers.",
        );
      }
      const row = await persistence.timeEntryRepository.update(
        request.params.id,
        {
          ...input,
          loggedTime:
            input.loggedTime ?? roundTimeEntryDuration(input.clockedInAt, input.clockedOutAt),
          updatedBy: requirePantryAuthContext(request).user.id,
          updatedAt: new Date().toISOString(),
        },
        hasPermission(context, "manageUsers") ? undefined : (ownVolunteerId ?? ""),
      );
      return row ?? sendProblem(reply, 404, "The requested time entry was not found.");
    },
  );

  app.delete(
    "/time-entries/:id",
    {
      schema: {
        tags: ["time-entries"],
        params: idParams,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const ownVolunteerId = await linkedVolunteerId(
        persistence,
        requirePantryAuthContext(request).user.id,
      );
      const result = await persistence.timeEntryRepository.delete(
        request.params.id,
        hasPermission(request.pantryAuthContext, "manageUsers")
          ? undefined
          : (ownVolunteerId ?? ""),
      );
      return Number(result.numDeletedRows)
        ? reply.code(204).send(null)
        : sendProblem(reply, 404, "The requested time entry was not found.");
    },
  );
}

type TimeEntryCursor = z.infer<typeof timeEntryCursorSchema>;
type TimeEntryListRows = Awaited<ReturnType<Persistence["timeEntryRepository"]["list"]>>;

function buildTimeEntryPage(rows: TimeEntryListRows, pageSize: number) {
  const items = rows.slice(0, pageSize).map(withDisplayNames);
  const lastItem = items.at(-1);
  return {
    items,
    ...(rows.length > pageSize && lastItem ? { cursor: encodeTimeEntryCursor(lastItem) } : {}),
  };
}

function encodeTimeEntryCursor(entry: TimeEntryCursor): string {
  return Buffer.from(JSON.stringify({ id: entry.id, clockedOutAt: entry.clockedOutAt })).toString(
    "base64url",
  );
}

function decodeTimeEntryCursor(cursor: string): TimeEntryCursor | undefined {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    const result = timeEntryCursorSchema.safeParse(value);
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

function withDisplayNames<
  T extends {
    personId: string;
    facilityId: string;
    volunteerFirstName: string | null;
    volunteerMiddleName: string | null;
    volunteerLastName: string | null;
    facilityName: string | null;
  },
>(row: T) {
  const {
    volunteerFirstName: firstName,
    volunteerMiddleName: middleName,
    volunteerLastName: lastName,
    facilityName,
    ...entry
  } = row;
  return {
    ...entry,
    personName: formatName({ firstName, middleName, lastName, id: entry.personId }),
    facilityName: facilityName || row.facilityId,
  };
}

async function linkedVolunteerId(
  persistence: Persistence,
  userId: string,
): Promise<string | undefined> {
  return persistence.timeEntryRepository.linkedVolunteerId(userId);
}

export async function getTimeEntryById(
  persistence: Persistence,
  id: string,
  userId: string,
  scope: "admin" | "self",
  canManageUsers: boolean,
) {
  const personId =
    scope === "self" || !canManageUsers
      ? ((await linkedVolunteerId(persistence, userId)) ?? "")
      : undefined;
  return persistence.timeEntryRepository.getById(id, personId);
}
