import { createHash, randomUUID } from "node:crypto";
import {
  clockInRequestSchema,
  clockInResponseSchema,
  clockOutRequestSchema,
  clockOutResponseSchema,
  problemDetailsSchema,
  timeTrackerFacilitiesResponseSchema,
  timeTrackerSetupRequestSchema,
  timeTrackerSetupResponseSchema,
  personLookupRequestSchema,
  personLookupResponseSchema,
  volunteerBadgeLookupRequestSchema,
  type TimeTrackerFacility,
} from "@thecaringplace/open-pantry-contracts";
import type { PersistenceDatabase } from "@thecaringplace/open-pantry-persistence";
import { sql, type Kysely } from "kysely";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import {
  clockInTokenLifetimeSeconds,
  clockOutTokenLifetimeSeconds,
  signTimeTrackerToken,
  trackerTokenLifetimeSeconds,
  verifyTimeTrackerToken,
} from "@thecaringplace/open-pantry-api-common/time-tracking/tracker-token.js";

type Database = Kysely<PersistenceDatabase>;

export function registerTimeTrackerRoutes(app: PantryFastifyInstance, db: Database): void {
  app.get(
    "/time-tracking/facilities",
    {
      schema: {
        tags: ["people"],
        response: { 200: timeTrackerFacilitiesResponseSchema },
      },
    },
    async (_request, reply) => {
      const facilities = await db
        .selectFrom("facilities")
        .select(["id", "name"])
        .where("active", "=", true)
        .orderBy("name")
        .execute();
      return reply.header("cache-control", "no-store").send({ facilities });
    },
  );

  app.post(
    "/time-tracking/setup",
    {
      schema: {
        tags: ["people"],
        body: timeTrackerSetupRequestSchema,
        response: { 200: timeTrackerSetupResponseSchema, 401: problemDetailsSchema },
      },
    },
    async (request, reply) => {
      const setupToken = verifyTimeTrackerToken(request.body.setupCode, "setup");
      if (!setupToken || setupToken.facilityId !== request.body.facilityId) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The facility or setup code is invalid.",
        );
      }

      const facility = await db
        .selectFrom("facilities")
        .select(["id", "name", "timezone", "hours"])
        .where("id", "=", setupToken.facilityId)
        .where("active", "=", true)
        .executeTakeFirst();
      if (!facility) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The facility or setup code is invalid.",
        );
      }

      const trackerToken = signTimeTrackerToken(
        { purpose: "tracker", facilityId: facility.id },
        trackerTokenLifetimeSeconds,
      );
      return reply.header("cache-control", "no-store").send({
        facility: {
          id: facility.id,
          name: facility.name,
          timezone: facility.timezone,
          hours: facility.hours,
        },
        token: trackerToken,
      });
    },
  );

  app.post(
    "/time-tracking/person-lookup",
    {
      schema: {
        tags: ["people"],
        body: personLookupRequestSchema,
        response: { 200: personLookupResponseSchema, 401: problemDetailsSchema },
      },
    },
    async (request, reply) => {
      const trackerToken = verifyTimeTrackerToken(request.body.trackerToken, "tracker");
      const facility =
        trackerToken && trackerToken.facilityId === request.body.facilityId
          ? await db
              .selectFrom("facilities")
              .selectAll()
              .where("id", "=", trackerToken.facilityId)
              .where("active", "=", true)
              .executeTakeFirst()
          : undefined;
      if (!trackerToken || !facility) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The tracker credentials are invalid.",
        );
      }

      const [month, day] = request.body.birthday.split("-").map(Number);
      const candidates = await db
        .selectFrom("people")
        .selectAll()
        .where("birthdayMonth", "=", month!)
        .where("birthdayDay", "=", day!)
        .where("status", "=", "active")
        .where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`)
        .execute();
      const volunteers = candidates.filter(
        (volunteer) =>
          volunteer.lastName?.toLocaleLowerCase() === request.body.lastName.toLocaleLowerCase(),
      );
      if (volunteers.length !== 1) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "Those volunteer details could not be verified.",
        );
      }

      const volunteer = volunteers[0]!;
      const currentEntry = await db
        .selectFrom("timeEntries")
        .selectAll()
        .where("personId", "=", volunteer.id)
        .where("clockedOutAt", "is", null)
        .orderBy("clockedInAt", "desc")
        .executeTakeFirst();
      const sessionToken = signTimeTrackerToken(
        currentEntry
          ? {
              purpose: "person-session",
              facilityId: facility.id,
              personId: volunteer.id,
              action: "clock-out",
              entryId: currentEntry.id,
            }
          : {
              purpose: "person-session",
              facilityId: facility.id,
              personId: volunteer.id,
              action: "clock-in",
            },
        currentEntry ? clockOutTokenLifetimeSeconds : clockInTokenLifetimeSeconds,
      );

      return reply.header("cache-control", "no-store").send({
        facilityId: facility.id,
        sessionToken,
        displayName: `${volunteer.firstName} ${volunteer.lastName}`,
        personId: volunteer.id,
        currentEntry: currentEntry ?? null,
      });
    },
  );

  app.post(
    "/time-tracking/badge-lookup",
    {
      schema: {
        tags: ["people"],
        body: volunteerBadgeLookupRequestSchema,
        response: { 200: personLookupResponseSchema, 401: problemDetailsSchema },
      },
    },
    async (request, reply) => {
      const trackerToken = verifyTimeTrackerToken(request.body.trackerToken, "tracker");
      const facility =
        trackerToken && trackerToken.facilityId === request.body.facilityId
          ? await db
              .selectFrom("facilities")
              .selectAll()
              .where("id", "=", trackerToken.facilityId)
              .where("active", "=", true)
              .executeTakeFirst()
          : undefined;
      if (!trackerToken || !facility) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The tracker credentials are invalid.",
        );
      }

      const tokenHash = createHash("sha256").update(request.body.badgeToken).digest("hex");
      const volunteer = await db
        .selectFrom("volunteerBadges")
        .innerJoin("people", "people.id", "volunteerBadges.personId")
        .select([
          "people.id",
          "people.firstName",
          "people.lastName",
          "people.status",
          "people.roles",
        ])
        .where("volunteerBadges.tokenHash", "=", tokenHash)
        .where("volunteerBadges.revokedAt", "is", null)
        .executeTakeFirst();
      if (!volunteer || volunteer.status !== "active" || !volunteer.roles.includes("volunteer")) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "That volunteer badge could not be verified.",
        );
      }

      const currentEntry = await db
        .selectFrom("timeEntries")
        .selectAll()
        .where("personId", "=", volunteer.id)
        .where("clockedOutAt", "is", null)
        .orderBy("clockedInAt", "desc")
        .executeTakeFirst();
      const sessionToken = signTimeTrackerToken(
        currentEntry
          ? {
              purpose: "person-session",
              facilityId: facility.id,
              personId: volunteer.id,
              action: "clock-out",
              entryId: currentEntry.id,
            }
          : {
              purpose: "person-session",
              facilityId: facility.id,
              personId: volunteer.id,
              action: "clock-in",
            },
        currentEntry ? clockOutTokenLifetimeSeconds : clockInTokenLifetimeSeconds,
      );

      return reply.header("cache-control", "no-store").send({
        facilityId: facility.id,
        sessionToken,
        displayName: `${volunteer.firstName} ${volunteer.lastName}`,
        personId: volunteer.id,
        currentEntry: currentEntry ?? null,
      });
    },
  );

  app.post(
    "/time-tracking/clock-in",
    {
      schema: {
        tags: ["people"],
        body: clockInRequestSchema,
        response: {
          200: clockInResponseSchema,
          401: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const session = verifyTimeTrackerToken(request.body.sessionToken, "person-session");
      if (!session || session.action !== "clock-in") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The volunteer session is invalid or expired.",
        );
      }
      const now = new Date();
      return db.transaction().execute(async (transaction) => {
        const volunteer = await transaction
          .selectFrom("people")
          .selectAll()
          .where("id", "=", session.personId)
          .where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`)
          .forUpdate()
          .executeTakeFirst();
        const facility = await transaction
          .selectFrom("facilities")
          .selectAll()
          .where("id", "=", session.facilityId)
          .where("active", "=", true)
          .executeTakeFirst();
        if (!volunteer || volunteer.status !== "active" || !facility) {
          return sendProblem(
            reply.header("cache-control", "no-store"),
            401,
            "The volunteer session is no longer valid.",
          );
        }

        const openEntry = await transaction
          .selectFrom("timeEntries")
          .select("id")
          .where("personId", "=", volunteer.id)
          .where("clockedOutAt", "is", null)
          .executeTakeFirst();
        if (openEntry) {
          return sendProblem(
            reply.header("cache-control", "no-store"),
            409,
            "The volunteer is already clocked in.",
          );
        }

        const nowIso = now.toISOString();
        const autoClockOutAt = nextFacilityClosingTime(now, facility);
        const row = {
          id: randomUUID(),
          personId: volunteer.id,
          clockedInAt: nowIso,
          clockedOutAt: null,
          autoClockOutAt,
          facilityId: facility.id,
          loggedTime: 0,
          createdBy: volunteer.id,
          createdAt: nowIso,
          updatedBy: volunteer.id,
          updatedAt: nowIso,
        };
        await transaction.insertInto("timeEntries").values(row).execute();
        const nextSessionToken = signTimeTrackerToken(
          {
            purpose: "person-session",
            facilityId: facility.id,
            personId: volunteer.id,
            action: "clock-out",
            entryId: row.id,
          },
          clockOutTokenLifetimeSeconds,
          now,
        );
        return reply.header("cache-control", "no-store").send({
          timeEntry: row,
          sessionToken: nextSessionToken,
        });
      });
    },
  );

  app.post(
    "/time-tracking/clock-out",
    {
      schema: {
        tags: ["people"],
        body: clockOutRequestSchema,
        response: {
          200: clockOutResponseSchema,
          401: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const session = verifyTimeTrackerToken(request.body.sessionToken, "person-session");
      if (!session || session.action !== "clock-out") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The volunteer session is invalid or expired.",
        );
      }
      const now = new Date();
      return db.transaction().execute(async (transaction) => {
        const volunteer = await transaction
          .selectFrom("people")
          .selectAll()
          .where("id", "=", session.personId)
          .where(sql<boolean>`roles @> ARRAY['volunteer']::text[]`)
          .forUpdate()
          .executeTakeFirst();
        const facility = await transaction
          .selectFrom("facilities")
          .select("id")
          .where("id", "=", session.facilityId)
          .where("active", "=", true)
          .executeTakeFirst();
        if (!volunteer || volunteer.status !== "active" || !facility) {
          return sendProblem(
            reply.header("cache-control", "no-store"),
            401,
            "The volunteer session is no longer valid.",
          );
        }
        const entry = await transaction
          .selectFrom("timeEntries")
          .selectAll()
          .where("id", "=", session.entryId)
          .where("personId", "=", session.personId)
          .where("facilityId", "=", session.facilityId)
          .forUpdate()
          .executeTakeFirst();
        if (!entry) {
          return sendProblem(
            reply.header("cache-control", "no-store"),
            409,
            "The time entry is no longer available.",
          );
        }

        const clockedOutAt = entry.clockedOutAt ?? now.toISOString();
        if (!entry.clockedOutAt) {
          await transaction
            .updateTable("timeEntries")
            .set({
              clockedOutAt,
              autoClockOutAt: null,
              loggedTime: Math.max(
                0,
                (Date.parse(clockedOutAt) - Date.parse(entry.clockedInAt)) / 3_600_000,
              ),
              updatedBy: volunteer.id,
              updatedAt: now.toISOString(),
            })
            .where("id", "=", entry.id)
            .execute();
        }
        return reply.header("cache-control", "no-store").send({ id: entry.id, clockedOutAt });
      });
    },
  );
}

function nextFacilityClosingTime(
  now: Date,
  facility: Pick<TimeTrackerFacility, "hours" | "timezone">,
): string | null {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: facility.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  const year = part("year");
  const month = part("month");
  const day = part("day");
  const weekdays = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ] as const;

  for (let offset = 0; offset < 7; offset += 1) {
    const calendarDay = new Date(Date.UTC(year, month - 1, day + offset));
    const hours = facility.hours[weekdays[calendarDay.getUTCDay()]!];
    if (!hours.close) {
      continue;
    }
    const [hour, minute] = hours.close.split(":").map(Number);
    const localCloseAsUtc = Date.UTC(
      calendarDay.getUTCFullYear(),
      calendarDay.getUTCMonth(),
      calendarDay.getUTCDate(),
      hour,
      minute,
    );
    let closeAt = localCloseAsUtc;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const closeParts = new Intl.DateTimeFormat("en-US", {
        timeZone: facility.timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date(closeAt));
      const getPart = (type: string) =>
        Number(closeParts.find((item) => item.type === type)?.value);
      const representedCloseAsUtc = Date.UTC(
        getPart("year"),
        getPart("month") - 1,
        getPart("day"),
        getPart("hour"),
        getPart("minute"),
      );
      closeAt += localCloseAsUtc - representedCloseAsUtc;
    }
    if (closeAt > now.getTime()) {
      return new Date(closeAt).toISOString();
    }
  }

  return null;
}
