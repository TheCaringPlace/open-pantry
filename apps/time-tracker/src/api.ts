import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import {
  type ClockInResponse,
  type ClockOutResponse,
  type TimeTrackerFacilityOption,
  type TimeTrackerSetupRequest,
  type TimeTrackerSetupResponse,
  type VolunteerLookupRequest,
  type VolunteerLookupResponse,
} from "@thecaringplace/open-pantry-contracts";

export const lookupVolunteer = (body: VolunteerLookupRequest): Promise<VolunteerLookupResponse> =>
  pantryApiClient.POST("/api/time-tracking/volunteer-lookup", { body }).then(unwrapApiResponse);

export async function listTimeTrackerFacilities(): Promise<TimeTrackerFacilityOption[]> {
  const result = await pantryApiClient.GET("/api/time-tracking/facilities").then(unwrapApiResponse);
  return result.facilities;
}

export const initializeTimeTracker = (
  body: TimeTrackerSetupRequest,
): Promise<TimeTrackerSetupResponse> =>
  pantryApiClient.POST("/api/time-tracking/setup", { body }).then(unwrapApiResponse);

export const clockIn = (sessionToken: string): Promise<ClockInResponse> =>
  pantryApiClient
    .POST("/api/time-tracking/clock-in", { body: { sessionToken } })
    .then(unwrapApiResponse);

export const clockOut = (sessionToken: string): Promise<ClockOutResponse> =>
  pantryApiClient
    .POST("/api/time-tracking/clock-out", { body: { sessionToken } })
    .then(unwrapApiResponse);
