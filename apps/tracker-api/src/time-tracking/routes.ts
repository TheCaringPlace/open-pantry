/// The kiosk routes opt into the shared rate-limit plugin with per-route limits, so the
/// route `config` needs the plugin's FastifyContextConfig augmentation in scope.
/// <reference types="@fastify/rate-limit" />
import { createHash, randomUUID } from "node:crypto";
import type { FastifyReply } from "fastify";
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
  volunteerRegistrationRequestSchema,
  type Person,
  type PersonLookupResponse,
  type TimeTrackerFacility,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import {
  clockInTokenLifetimeSeconds,
  clockOutTokenLifetimeSeconds,
  signTimeTrackerToken,
  trackerTokenLifetimeSeconds,
  verifyTimeTrackerToken,
} from "@thecaringplace/open-pantry-api-common/time-tracking/tracker-token.js";

export function registerTimeTrackerRoutes(
  app: PantryFastifyInstance,
  persistence: Persistence,
): void {
  app.get(
    "/facilities",
    {
      schema: {
        tags: ["people"],
        response: { 200: timeTrackerFacilitiesResponseSchema },
      },
    },
    async (_request, reply) => {
      const facilities = await persistence.facilityRepository.listActive();
      return reply.header("cache-control", "no-store").send({ facilities });
    },
  );

  app.post(
    "/setup",
    {
      schema: {
        tags: ["people"],
        body: timeTrackerSetupRequestSchema,
        response: { 200: timeTrackerSetupResponseSchema, 401: problemDetailsSchema },
      },
      // Kiosk routes are unauthenticated by design, so each one keeps its own strict limit
      // even when the shared per-IP limit is disabled.
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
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

      const facility = await persistence.facilityRepository.getActiveById(setupToken.facilityId);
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
    "/volunteers/lookup",
    {
      schema: {
        tags: ["people"],
        body: personLookupRequestSchema,
        response: { 200: personLookupResponseSchema, 401: problemDetailsSchema },
      },
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
      const facility = await getActiveTrackerFacility(
        persistence,
        request.body.trackerToken,
        request.body.facilityId,
      );
      if (!facility) {
        return sendInvalidTrackerCredentials(reply);
      }

      const volunteers = await persistence.peopleRepository.findActiveVolunteersForLookup(
        request.body.lastName,
        request.body.birthday,
      );
      request.log.info(
        { ip: request.ip, facilityId: request.body.facilityId, matches: volunteers.length },
        "kiosk volunteer lookup",
      );
      const [volunteer] = volunteers;
      if (volunteers.length !== 1 || !volunteer) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "Those volunteer details could not be verified.",
        );
      }

      return sendPersonSessionReply(persistence, reply, facility, volunteer);
    },
  );

  app.post(
    "/volunteers/badge-lookup",
    {
      schema: {
        tags: ["people"],
        body: volunteerBadgeLookupRequestSchema,
        response: { 200: personLookupResponseSchema, 401: problemDetailsSchema },
      },
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
      const facility = await getActiveTrackerFacility(
        persistence,
        request.body.trackerToken,
        request.body.facilityId,
      );
      if (!facility) {
        return sendInvalidTrackerCredentials(reply);
      }

      const tokenHash = createHash("sha256").update(request.body.badgeToken).digest("hex");
      const volunteer = await persistence.volunteerBadgeRepository.findActiveByTokenHash(tokenHash);
      if (!volunteer || volunteer.status !== "active" || !volunteer.roles.includes("volunteer")) {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "That volunteer badge could not be verified.",
        );
      }

      return sendPersonSessionReply(persistence, reply, facility, volunteer);
    },
  );

  app.post(
    "/volunteers",
    {
      schema: {
        tags: ["people"],
        body: volunteerRegistrationRequestSchema,
        response: {
          200: personLookupResponseSchema,
          201: personLookupResponseSchema,
          401: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
      const { facilityId, trackerToken, firstName, lastName, birthday } = request.body;
      const token = verifyTimeTrackerToken(trackerToken, "tracker");
      if (token?.facilityId !== facilityId) {
        return sendInvalidTrackerCredentials(reply);
      }

      const now = new Date();
      const result = await persistence.timeEntryRepository.registerVolunteer({
        id: randomUUID(),
        facilityId,
        firstName,
        lastName,
        birthday,
        now,
        getAutoClockOutAt: (site) => nextFacilityClosingTime(now, site),
      });
      request.log.info(
        { ip: request.ip, facilityId, status: result.status },
        "kiosk volunteer registration",
      );
      if (result.status === "invalid-facility") {
        return sendInvalidTrackerCredentials(reply);
      }
      if (result.status === "conflict") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          409,
          "We couldn’t complete registration with these details. If you already volunteer, return to sign in. Otherwise, ask a staff member for help.",
        );
      }

      return sendPersonSessionReply(
        persistence,
        reply.code(result.status === "created" ? 201 : 200),
        { id: facilityId },
        result.person,
        result.currentEntry,
      );
    },
  );

  app.post(
    "/clock-in",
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
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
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
      const result = await persistence.timeEntryRepository.clockIn({
        id: randomUUID(),
        personId: session.personId,
        facilityId: session.facilityId,
        now,
        getAutoClockOutAt: (facility) => nextFacilityClosingTime(now, facility),
      });
      if (result.status === "invalid") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The volunteer session is no longer valid.",
        );
      }
      if (result.status === "already-clocked-in") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          409,
          "The volunteer is already clocked in.",
        );
      }
      const nextSessionToken = signTimeTrackerToken(
        {
          purpose: "person-session",
          facilityId: result.facility.id,
          personId: result.volunteer.id,
          action: "clock-out",
          entryId: result.row.id,
        },
        clockOutTokenLifetimeSeconds,
        now,
      );
      return reply.header("cache-control", "no-store").send({
        timeEntry: result.row,
        sessionToken: nextSessionToken,
      });
    },
  );

  app.post(
    "/clock-out",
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
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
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
      const result = await persistence.timeEntryRepository.clockOut({
        personId: session.personId,
        facilityId: session.facilityId,
        entryId: session.entryId,
        now: now.toISOString(),
      });
      if (result.status === "invalid") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          401,
          "The volunteer session is no longer valid.",
        );
      }
      if (result.status === "unavailable") {
        return sendProblem(
          reply.header("cache-control", "no-store"),
          409,
          "The time entry is no longer available.",
        );
      }
      return reply
        .header("cache-control", "no-store")
        .send({ id: result.id, clockedOutAt: result.clockedOutAt });
    },
  );
}

async function getActiveTrackerFacility(
  persistence: Persistence,
  tokenValue: string,
  facilityId: string,
) {
  const token = verifyTimeTrackerToken(tokenValue, "tracker");
  return token && token.facilityId === facilityId
    ? persistence.facilityRepository.getActive(token.facilityId)
    : undefined;
}

function sendInvalidTrackerCredentials(reply: FastifyReply) {
  return sendProblem(
    reply.header("cache-control", "no-store"),
    401,
    "The tracker credentials are invalid.",
  );
}

async function sendPersonSessionReply(
  persistence: Persistence,
  reply: FastifyReply,
  facility: Pick<TimeTrackerFacility, "id">,
  volunteer: Pick<Person, "id" | "firstName" | "lastName">,
  registrationEntry?: PersonLookupResponse["currentEntry"],
) {
  const currentEntry =
    registrationEntry === undefined
      ? await persistence.timeEntryRepository.getOpenEntry(volunteer.id)
      : registrationEntry;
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
    const weekday = weekdays.at(calendarDay.getUTCDay());
    if (weekday === undefined) {
      continue;
    }
    const hours = facility.hours[weekday];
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
