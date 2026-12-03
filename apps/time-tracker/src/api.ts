import { requestJson } from "@thecaringplace/open-pantry-api-client";
import {
  clockInRequestSchema,
  clockInResponseSchema,
  clockOutRequestSchema,
  clockOutResponseSchema,
  timeTrackerFacilitiesResponseSchema,
  timeTrackerSetupRequestSchema,
  timeTrackerSetupResponseSchema,
  volunteerLookupRequestSchema,
  volunteerLookupResponseSchema,
  type ClockOutResponse,
  type ClockInResponse,
  type TimeTrackerFacilityOption,
  type TimeTrackerSetupRequest,
  type TimeTrackerSetupResponse,
  type VolunteerLookupRequest,
  type VolunteerLookupResponse,
} from "@thecaringplace/open-pantry-contracts";

export async function lookupVolunteer(
  input: VolunteerLookupRequest,
): Promise<VolunteerLookupResponse> {
  const body = volunteerLookupRequestSchema.parse(input);
  return requestJson("/api/time-tracking/volunteer-lookup", {
    parser: (value: unknown) => volunteerLookupResponseSchema.parse(value),
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function listTimeTrackerFacilities(): Promise<TimeTrackerFacilityOption[]> {
  const result = await requestJson("/api/time-tracking/facilities", {
    parser: (value: unknown) => timeTrackerFacilitiesResponseSchema.parse(value),
  });
  return result.facilities;
}

export async function initializeTimeTracker(
  input: TimeTrackerSetupRequest,
): Promise<TimeTrackerSetupResponse> {
  const body = timeTrackerSetupRequestSchema.parse(input);
  return requestJson("/api/time-tracking/setup", {
    parser: (value: unknown) => timeTrackerSetupResponseSchema.parse(value),
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function clockIn(sessionToken: string): Promise<ClockInResponse> {
  const body = clockInRequestSchema.parse({ sessionToken });
  return requestJson("/api/time-tracking/clock-in", {
    parser: (value: unknown) => clockInResponseSchema.parse(value),
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function clockOut(sessionToken: string): Promise<ClockOutResponse> {
  const body = clockOutRequestSchema.parse({ sessionToken });
  return requestJson("/api/time-tracking/clock-out", {
    parser: (value: unknown) => clockOutResponseSchema.parse(value),
    method: "POST",
    body: JSON.stringify(body),
  });
}
