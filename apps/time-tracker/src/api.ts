import { createApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import type { paths } from "./generated/api.js";
import {
  type ClockInResponse,
  type ClockOutResponse,
  type TimeTrackerFacilityOption,
  type TimeTrackerSetupRequest,
  type TimeTrackerSetupResponse,
  type PersonLookupRequest,
  type PersonLookupResponse,
  type VolunteerBadgeLookupRequest,
  type VolunteerRegistrationRequest,
} from "@thecaringplace/open-pantry-contracts";

const trackerApiClient = createApiClient<paths>();

export const lookupVolunteer = (body: PersonLookupRequest): Promise<PersonLookupResponse> =>
  trackerApiClient.POST("/api/time-tracking/person-lookup", { body }).then(unwrapApiResponse);

export const lookupVolunteerByBadge = (
  body: VolunteerBadgeLookupRequest,
): Promise<PersonLookupResponse> =>
  trackerApiClient.POST("/api/time-tracking/badge-lookup", { body }).then(unwrapApiResponse);

export const registerVolunteer = (
  body: VolunteerRegistrationRequest,
): Promise<PersonLookupResponse> =>
  trackerApiClient.POST("/api/time-tracking/volunteers", { body }).then(unwrapApiResponse);

export async function listTimeTrackerFacilities(): Promise<TimeTrackerFacilityOption[]> {
  const result = await trackerApiClient
    .GET("/api/time-tracking/facilities")
    .then(unwrapApiResponse);
  return result.facilities;
}

export const initializeTimeTracker = (
  body: TimeTrackerSetupRequest,
): Promise<TimeTrackerSetupResponse> =>
  trackerApiClient.POST("/api/time-tracking/setup", { body }).then(unwrapApiResponse);

export const clockIn = (sessionToken: string): Promise<ClockInResponse> =>
  trackerApiClient
    .POST("/api/time-tracking/clock-in", { body: { sessionToken } })
    .then(unwrapApiResponse);

export const clockOut = (sessionToken: string): Promise<ClockOutResponse> =>
  trackerApiClient
    .POST("/api/time-tracking/clock-out", { body: { sessionToken } })
    .then(unwrapApiResponse);
