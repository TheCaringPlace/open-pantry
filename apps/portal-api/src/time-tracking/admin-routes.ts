import { randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";
import {
  problemDetailsSchema,
  timeEntryDetailSchema,
  timeEntryDetailPatchSchema,
  timeEntryListQuerySchema,
  timeEntryListResponseSchema,
  timeEntrySchema,
  timeEntryTotalResponseSchema,
  formatName,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import { z } from "zod";
import type { PantryAuth } from "../auth/auth.js";
import { authenticatedPreHandler, contentAccessPreHandler } from "../auth/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import {
  advancedFilterCondition,
  searchPattern,
} from "@thecaringplace/open-pantry-api-common/http/pagination.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { SettingsStore } from "../settings/settings-store.js";

const idParams = z.object({ id: z.string().min(1) }).strict();
const timeEntryCursorSchema = z
  .object({ id: z.string().min(1), clockedOutAt: z.string().nullable() })
  .strict();
const PAGE_SIZE = 50;
const TIME_ENTRY_FILTER_FIELDS = new Set(Object.keys(timeEntrySchema.shape));

export function registerTimeEntryAdminRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const { db, pool } = persistence;
  const authorize = contentAccessPreHandler(auth, pool, settings);
  const authenticate = authenticatedPreHandler(auth, pool, settings);

  app.get(
    "/my-time-total",
    {
      schema: {
        tags: ["time-entries"],
        response: { 200: timeEntryTotalResponseSchema },
      },
      preHandler: authenticate,
    },
    async (request) => {
      const result = await db
        .selectFrom("timeEntries")
        .select((expression) => expression.fn.sum("loggedTime").as("totalHours"))
        .where(
          "volunteerId",
          "=",
          (await linkedVolunteerId(db, request.pantryAuthContext!.user.id)) ?? "",
        )
        .executeTakeFirst();
      return { totalHours: Number(result?.totalHours ?? 0) };
    },
  );

  app.get(
    "/my-time-entries",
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
      const after = cursor ? decodeTimeEntryCursor(cursor) : undefined;
      let query = db
        .selectFrom("timeEntries")
        .leftJoin("volunteers as entryVolunteer", "entryVolunteer.id", "timeEntries.volunteerId")
        .leftJoin("facilities as entryFacility", "entryFacility.id", "timeEntries.facilityId")
        .selectAll("timeEntries")
        .select([
          "entryVolunteer.firstName as volunteerFirstName",
          "entryVolunteer.middleName as volunteerMiddleName",
          "entryVolunteer.lastName as volunteerLastName",
          "entryFacility.name as facilityName",
        ])
        .where(
          "timeEntries.volunteerId",
          "=",
          (await linkedVolunteerId(db, request.pantryAuthContext!.user.id)) ?? "",
        )
        .orderBy("timeEntries.clockedOutAt", "desc")
        .orderBy("timeEntries.id", "desc")
        .limit(PAGE_SIZE + 1);
      if (after) {
        query = query.where((eb) =>
          after.clockedOutAt === null
            ? eb.or([
                eb.and([
                  eb("timeEntries.clockedOutAt", "is", null),
                  eb("timeEntries.id", "<", after.id),
                ]),
                eb("timeEntries.clockedOutAt", "is not", null),
              ])
            : eb.or([
                eb("timeEntries.clockedOutAt", "<", after.clockedOutAt),
                eb.and([
                  eb("timeEntries.clockedOutAt", "=", after.clockedOutAt),
                  eb("timeEntries.id", "<", after.id),
                ]),
              ]),
        );
      }
      if (search) {
        const pattern = searchPattern(search);
        query = query.where((eb) =>
          eb.or([
            eb("timeEntries.id", "ilike", pattern),
            eb("timeEntries.volunteerId", "ilike", pattern),
            eb("timeEntries.facilityId", "ilike", pattern),
          ]),
        );
      }
      for (const filter of request.query.filters ?? []) {
        query = query.where(
          advancedFilterCondition("timeEntries", filter, TIME_ENTRY_FILTER_FIELDS),
        );
      }
      const rows = await query.execute();
      const items = rows.slice(0, PAGE_SIZE).map(withDisplayNames);
      return {
        items,
        ...(rows.length > PAGE_SIZE && items.length
          ? { cursor: encodeTimeEntryCursor(items.at(-1)!) }
          : {}),
      };
    },
  );

  app.post(
    "/my-time-entries",
    {
      schema: {
        tags: ["time-entries"],
        body: timeEntryDetailSchema,
        response: { 201: timeEntrySchema, 403: problemDetailsSchema, 404: problemDetailsSchema },
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      const actorId = request.pantryAuthContext!.user.id;
      const volunteerId = await linkedVolunteerId(db, actorId);
      if (!volunteerId) {
        return sendProblem(reply, 404, "Your account is not associated with a volunteer record.");
      }
      if (request.body.volunteerId !== volunteerId) {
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
        loggedTime: request.body.clockedOutAt
          ? Math.max(
              0,
              (Date.parse(request.body.clockedOutAt) - Date.parse(request.body.clockedInAt)) /
                3_600_000,
            )
          : 0,
        createdBy: actorId,
        createdAt: now,
        updatedBy: actorId,
        updatedAt: now,
      };
      await db.insertInto("timeEntries").values(entry).execute();
      return reply.code(201).send(entry);
    },
  );

  app.get(
    "/my-time-entries/:id",
    {
      schema: {
        tags: ["time-entries"],
        params: idParams,
        response: { 200: timeEntrySchema, 404: problemDetailsSchema },
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      const volunteerId = await linkedVolunteerId(db, request.pantryAuthContext!.user.id);
      const entry = await db
        .selectFrom("timeEntries")
        .selectAll()
        .where("id", "=", request.params.id)
        .where("volunteerId", "=", volunteerId ?? "")
        .executeTakeFirst();
      return entry ?? sendProblem(reply, 404, "The requested time entry was not found.");
    },
  );

  app.patch(
    "/my-time-entries/:id",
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
      const actorId = request.pantryAuthContext!.user.id;
      const volunteerId = await linkedVolunteerId(db, actorId);
      if (!volunteerId) {
        return sendProblem(reply, 404, "Your account is not associated with a volunteer record.");
      }
      if (request.body.volunteerId && request.body.volunteerId !== volunteerId) {
        return sendProblem(reply, 403, "You can only assign entries to your own volunteer record.");
      }
      const existing = await db
        .selectFrom("timeEntries")
        .selectAll()
        .where("id", "=", request.params.id)
        .where("volunteerId", "=", volunteerId)
        .executeTakeFirst();
      if (!existing) {
        return sendProblem(reply, 404, "The requested time entry was not found.");
      }
      const input = timeEntryDetailSchema.parse({ ...existing, ...request.body, volunteerId });
      const updated = await db
        .updateTable("timeEntries")
        .set({
          ...input,
          loggedTime: input.clockedOutAt
            ? Math.max(
                0,
                (Date.parse(input.clockedOutAt) - Date.parse(input.clockedInAt)) / 3_600_000,
              )
            : 0,
          updatedBy: actorId,
          updatedAt: new Date().toISOString(),
        })
        .where("id", "=", request.params.id)
        .returningAll()
        .executeTakeFirstOrThrow();
      return updated;
    },
  );

  app.delete(
    "/my-time-entries/:id",
    {
      schema: {
        tags: ["time-entries"],
        params: idParams,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      const volunteerId = await linkedVolunteerId(db, request.pantryAuthContext!.user.id);
      const result = await db
        .deleteFrom("timeEntries")
        .where("id", "=", request.params.id)
        .where("volunteerId", "=", volunteerId ?? "")
        .executeTakeFirst();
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
      const { cursor, search, volunteerId } = request.query;
      const after = cursor ? decodeTimeEntryCursor(cursor) : undefined;
      const context = request.pantryAuthContext!;
      const canReadAllEntries = context.access.includes("manageUsers");
      const ownVolunteerId = await linkedVolunteerId(db, context.user.id);
      if (volunteerId && !canReadAllEntries && volunteerId !== ownVolunteerId) {
        return sendProblem(
          reply,
          403,
          "User management access is required to view other users' entries.",
        );
      }
      let query = db
        .selectFrom("timeEntries")
        .leftJoin("volunteers as entryVolunteer", "entryVolunteer.id", "timeEntries.volunteerId")
        .leftJoin("facilities as entryFacility", "entryFacility.id", "timeEntries.facilityId")
        .selectAll("timeEntries")
        .select([
          "entryVolunteer.firstName as volunteerFirstName",
          "entryVolunteer.middleName as volunteerMiddleName",
          "entryVolunteer.lastName as volunteerLastName",
          "entryFacility.name as facilityName",
        ])
        .orderBy("timeEntries.clockedOutAt", "desc")
        .orderBy("timeEntries.id", "desc")
        .limit(PAGE_SIZE + 1);
      if (after) {
        query = query.where((eb) =>
          after.clockedOutAt === null
            ? eb.or([
                eb.and([
                  eb("timeEntries.clockedOutAt", "is", null),
                  eb("timeEntries.id", "<", after.id),
                ]),
                eb("timeEntries.clockedOutAt", "is not", null),
              ])
            : eb.or([
                eb("timeEntries.clockedOutAt", "<", after.clockedOutAt),
                eb.and([
                  eb("timeEntries.clockedOutAt", "=", after.clockedOutAt),
                  eb("timeEntries.id", "<", after.id),
                ]),
              ]),
        );
      }
      if (canReadAllEntries && volunteerId) {
        query = query.where("timeEntries.volunteerId", "=", volunteerId);
      } else if (!canReadAllEntries) {
        query = query.where("timeEntries.volunteerId", "=", ownVolunteerId ?? "");
      }
      if (search) {
        const pattern = searchPattern(search);
        query = query.where((eb) =>
          eb.or([
            eb("timeEntries.id", "ilike", pattern),
            eb("timeEntries.volunteerId", "ilike", pattern),
            eb("timeEntries.facilityId", "ilike", pattern),
          ]),
        );
      }
      for (const filter of request.query.filters ?? []) {
        query = query.where(
          advancedFilterCondition("timeEntries", filter, TIME_ENTRY_FILTER_FIELDS),
        );
      }
      const rows = await query.execute();
      const items = rows.slice(0, PAGE_SIZE).map(withDisplayNames);
      return {
        items,
        ...(rows.length > PAGE_SIZE && items.length
          ? { cursor: encodeTimeEntryCursor(items.at(-1)!) }
          : {}),
      };
    },
  );

  app.post(
    "/time-entries",
    {
      schema: {
        tags: ["time-entries"],
        body: timeEntryDetailSchema,
        response: { 201: timeEntrySchema, 400: problemDetailsSchema, 403: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const actor = request.pantryAuthContext!.user.id;
      const now = new Date().toISOString();
      const input = request.body;
      const ownVolunteerId = await linkedVolunteerId(db, actor);
      if (
        input.volunteerId !== ownVolunteerId &&
        !request.pantryAuthContext!.access.includes("manageUsers")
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
        loggedTime: input.clockedOutAt
          ? Math.max(
              0,
              (Date.parse(input.clockedOutAt) - Date.parse(input.clockedInAt)) / 3_600_000,
            )
          : 0,
        createdBy: actor,
        createdAt: now,
        updatedBy: actor,
        updatedAt: now,
      };
      await db.insertInto("timeEntries").values(row).execute();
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
      preHandler: authorize,
    },
    async (request, reply) => {
      const context = request.pantryAuthContext!;
      let query = db.selectFrom("timeEntries").selectAll().where("id", "=", request.params.id);
      if (!context.access.includes("manageUsers")) {
        query = query.where(
          "volunteerId",
          "=",
          (await linkedVolunteerId(db, context.user.id)) ?? "",
        );
      }
      const row = await query.executeTakeFirst();
      return row ?? sendProblem(reply, 404, "The requested time entry was not found.");
    },
  );

  app.patch(
    "/time-entries/:id",
    {
      schema: {
        tags: ["time-entries"],
        params: idParams,
        body: timeEntryDetailSchema,
        response: { 200: timeEntrySchema, 403: problemDetailsSchema, 404: problemDetailsSchema },
      },
      preHandler: authorize,
    },
    async (request, reply) => {
      const input = request.body;
      const context = request.pantryAuthContext!;
      const ownVolunteerId = await linkedVolunteerId(db, context.user.id);
      if (input.volunteerId !== ownVolunteerId && !context.access.includes("manageUsers")) {
        return sendProblem(
          reply,
          403,
          "User management access is required to assign entries to other volunteers.",
        );
      }
      let query = db
        .updateTable("timeEntries")
        .set({
          ...input,
          loggedTime: input.clockedOutAt
            ? Math.max(
                0,
                (Date.parse(input.clockedOutAt) - Date.parse(input.clockedInAt)) / 3_600_000,
              )
            : 0,
          updatedBy: request.pantryAuthContext!.user.id,
          updatedAt: new Date().toISOString(),
        })
        .where("id", "=", request.params.id);
      if (!context.access.includes("manageUsers")) {
        query = query.where("volunteerId", "=", ownVolunteerId ?? "");
      }
      const row = await query.returningAll().executeTakeFirst();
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
      const ownVolunteerId = await linkedVolunteerId(db, request.pantryAuthContext!.user.id);
      const result = await db
        .deleteFrom("timeEntries")
        .where("id", "=", request.params.id)
        .$if(!request.pantryAuthContext!.access.includes("manageUsers"), (query) =>
          query.where("volunteerId", "=", ownVolunteerId ?? ""),
        )
        .executeTakeFirst();
      return Number(result.numDeletedRows)
        ? reply.code(204).send(null)
        : sendProblem(reply, 404, "The requested time entry was not found.");
    },
  );
}

type TimeEntryCursor = z.infer<typeof timeEntryCursorSchema>;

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
    volunteerId: string;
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
    volunteerName: formatName({ firstName, middleName, lastName, id: entry.volunteerId }),
    facilityName: facilityName || row.facilityId,
  };
}

async function linkedVolunteerId(
  db: Persistence["db"],
  userId: string,
): Promise<string | undefined> {
  const volunteer = await db
    .selectFrom("volunteers")
    .select("id")
    .where("userId", "=", userId)
    .executeTakeFirst();
  return volunteer?.id;
}
