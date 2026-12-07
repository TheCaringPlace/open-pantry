import { createApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import type { paths } from "../../time-tracker/src/generated/api.js";
import type {
  ClientBadgeLookupRequest,
  ClientKioskLookupResponse,
  ClientKioskServicesResponse,
  ClientKioskStartVisitRequest,
  ClientKioskStartVisitResponse,
  TimeTrackerFacilityOption,
  TimeTrackerSetupRequest,
  TimeTrackerSetupResponse,
} from "@thecaringplace/open-pantry-contracts";

const api = createApiClient<paths>();

export async function listFacilities(): Promise<TimeTrackerFacilityOption[]> {
  const result = await api.GET("/api/client-kiosk/facilities").then(unwrapApiResponse);
  return result.facilities;
}

export const setupKiosk = (body: TimeTrackerSetupRequest): Promise<TimeTrackerSetupResponse> =>
  api.POST("/api/client-kiosk/setup", { body }).then(unwrapApiResponse);

export async function listServices(
  facilityId: string,
  trackerToken: string,
): Promise<ClientKioskServicesResponse> {
  const result = await api
    .POST("/api/client-kiosk/services", { body: { facilityId, trackerToken } })
    .then(unwrapApiResponse);
  return result;
}

export const lookupClient = (body: ClientBadgeLookupRequest): Promise<ClientKioskLookupResponse> =>
  api.POST("/api/client-kiosk/badge-lookup", { body }).then(unwrapApiResponse);

export const startVisit = (
  body: ClientKioskStartVisitRequest,
): Promise<ClientKioskStartVisitResponse> =>
  api.POST("/api/client-kiosk/start-visit", { body }).then(unwrapApiResponse);

export const completeVisit = (sessionToken: string) =>
  api.POST("/api/client-kiosk/complete-visit", { body: { sessionToken } }).then(unwrapApiResponse);
