import http from "k6/http";
import { check, sleep } from "k6";

/* global __ENV, __ITER, __VU */

const portalBaseUrl = (__ENV.PORTAL_BASE_URL || "http://127.0.0.1:8080").replace(/\/+$/, "");
const trackerBaseUrl = (__ENV.TRACKER_BASE_URL || "http://127.0.0.1:8081").replace(/\/+$/, "");
const portalToken = __ENV.PORTAL_TOKEN;
const trackerSetupCode = __ENV.TRACKER_SETUP_CODE || "";
const trackerFacilityId = __ENV.TRACKER_FACILITY_ID || "";
const trackerBadgeToken = __ENV.TRACKER_BADGE_TOKEN || "";
const trackerVolunteerLastName = __ENV.TRACKER_VOLUNTEER_LAST_NAME || "";
const trackerVolunteerBirthday = __ENV.TRACKER_VOLUNTEER_BIRTHDAY || "";
const targetVus = Number(__ENV.TARGET_VUS || "8");

if (!portalToken) {
  throw new Error("Set PORTAL_TOKEN to a personal access token for a test Portal account.");
}

if (!Number.isInteger(targetVus) || targetVus < 1) {
  throw new Error("TARGET_VUS must be a positive integer.");
}

if (
  Boolean(trackerSetupCode) !== Boolean(trackerFacilityId) ||
  (trackerSetupCode &&
    !(
      (trackerBadgeToken && /^\d{24}$/.test(trackerBadgeToken)) ||
      (trackerVolunteerLastName && /^\d{2}-\d{2}$/.test(trackerVolunteerBirthday))
    ))
) {
  throw new Error(
    "To load-test kiosk lookups, set TRACKER_SETUP_CODE, TRACKER_FACILITY_ID, and either a 24-digit TRACKER_BADGE_TOKEN or TRACKER_VOLUNTEER_LAST_NAME plus TRACKER_VOLUNTEER_BIRTHDAY in MM-DD format.",
  );
}

export const options = {
  stages: [
    { duration: __ENV.RAMP_UP || "1m", target: targetVus },
    { duration: __ENV.HOLD || "4m", target: targetVus },
    { duration: "1m", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.02"],
    http_req_duration: ["p(95)<1500"],
  },
};

export function setup() {
  if (!trackerSetupCode) {
    return { trackerToken: "" };
  }

  const response = http.post(
    `${trackerBaseUrl}/api/time-tracking/setup`,
    JSON.stringify({ facilityId: trackerFacilityId, setupCode: trackerSetupCode }),
    {
      headers: { "Content-Type": "application/json" },
      tags: { name: "tracker_setup" },
    },
  );
  const body = parseJson(response);
  if (response.status !== 200 || typeof body?.token !== "string") {
    throw new Error("Time Tracker setup failed; check the setup code, facility, and tracker URL.");
  }

  return { trackerToken: body.token };
}

export default function (data) {
  const choice = Math.random();

  if (choice < 0.15) {
    browseTimeTracker(data?.trackerToken || "");
  } else if (choice < 0.25) {
    createAndDeleteVisit();
  } else if (choice < 0.6) {
    browsePeople();
  } else if (choice < 0.85) {
    browseVisits();
  } else {
    readDailyActivity();
  }

  // Approximate time spent reading or interacting between API-backed screens.
  sleep(1 + Math.random() * 2);
}

function browsePeople() {
  const response = http.get(`${portalBaseUrl}/api/people?pageSize=25&role=client`, portalParams());
  expectSuccess(response, "portal_people_list");

  if (Math.random() < 0.35) {
    const id = randomItemId(response);
    if (id) {
      const detail = http.get(
        `${portalBaseUrl}/api/people/${encodeURIComponent(id)}`,
        portalParams("portal_person_detail"),
      );
      expectSuccess(detail, "portal_person_detail");
    }
  }
}

function browseVisits() {
  const response = http.get(`${portalBaseUrl}/api/visits?pageSize=25`, portalParams());
  expectSuccess(response, "portal_visit_list");

  if (Math.random() < 0.35) {
    const id = randomItemId(response);
    if (id) {
      const detail = http.get(
        `${portalBaseUrl}/api/visits/${encodeURIComponent(id)}`,
        portalParams("portal_visit_detail"),
      );
      expectSuccess(detail, "portal_visit_detail");
    }
  }
}

function createAndDeleteVisit() {
  const clients = http.get(
    `${portalBaseUrl}/api/people?pageSize=25&role=client`,
    portalParams("portal_write_client_list"),
  );
  expectSuccess(clients, "portal_write_client_list");

  const clientId = randomItemId(clients);
  check(clientId, {
    "visit write flow found a seeded client": (id) => Boolean(id),
  });
  if (!clientId) {
    return;
  }

  let visitId = "";
  try {
    const created = http.post(
      `${portalBaseUrl}/api/visits`,
      JSON.stringify({
        occurredAt: new Date().toISOString(),
        performedByVolunteerId: null,
        status: "completed",
        legacyId: `k6-${__VU}-${__ITER}-${Date.now()}`,
        clientId,
        administrations: [],
        clientSnapshot: null,
        customFields: {},
      }),
      portalParams("portal_visit_create", "application/json"),
    );
    check(created, {
      "portal_visit_create returns 201": (response) => response.status === 201,
    });
    if (created.status !== 201) {
      console.error(`Visit creation failed (${created.status}): ${created.body}`);
      return;
    }

    const body = parseJson(created);
    visitId = typeof body?.id === "string" ? body.id : "";
    check(visitId, {
      "portal_visit_create returns an ID for cleanup": (id) => Boolean(id),
    });
  } finally {
    if (visitId) {
      const deleted = http.del(
        `${portalBaseUrl}/api/visits/${encodeURIComponent(visitId)}`,
        null,
        portalParams("portal_visit_delete"),
      );
      check(deleted, {
        "portal_visit_delete returns 204": (response) => response.status === 204,
      });
    }
  }
}

function readDailyActivity() {
  const to = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const response = http.get(
    `${portalBaseUrl}/api/reports/daily-activity?from=${from}&to=${to}`,
    portalParams(),
  );
  expectSuccess(response, "portal_daily_activity_report");
}

function browseTimeTracker(trackerToken) {
  const facilities = http.get(`${trackerBaseUrl}/api/time-tracking/facilities`, {
    tags: { name: "tracker_facilities" },
  });
  expectSuccess(facilities, "tracker_facilities");

  if (!trackerToken) {
    return;
  }

  const lookupBody = trackerBadgeToken
    ? {
        facilityId: trackerFacilityId,
        badgeToken: trackerBadgeToken,
        trackerToken,
      }
    : {
        facilityId: trackerFacilityId,
        lastName: trackerVolunteerLastName,
        birthday: trackerVolunteerBirthday,
        trackerToken,
      };
  const lookup = http.post(
    `${trackerBaseUrl}/api/time-tracking/${trackerBadgeToken ? "badge-lookup" : "person-lookup"}`,
    JSON.stringify(lookupBody),
    {
      headers: { "Content-Type": "application/json" },
      tags: { name: "tracker_volunteer_lookup" },
    },
  );
  expectSuccess(lookup, "tracker_volunteer_lookup");
}

function randomItemId(response) {
  const body = parseJson(response);
  if (!Array.isArray(body?.items) || body.items.length === 0) {
    return "";
  }

  const item = body.items[Math.floor(Math.random() * body.items.length)];
  return typeof item?.id === "string" ? item.id : "";
}

function parseJson(response) {
  try {
    return JSON.parse(response.body || "{}");
  } catch {
    return {};
  }
}

function expectSuccess(response, name) {
  check(response, {
    [`${name} returns 2xx`]: (result) => result.status >= 200 && result.status < 300,
  });
}

function portalParams(name = "portal_request", contentType = "") {
  return {
    headers: {
      Authorization: `Bearer ${portalToken}`,
      ...(contentType ? { "Content-Type": contentType } : {}),
    },
    tags: { name },
  };
}
