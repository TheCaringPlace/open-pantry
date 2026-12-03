import {
  facilityDetailsSchema,
  facilityListResponseSchema,
  facilitySchema,
  timeTrackerSetupCodeResponseSchema,
  type Facility,
  type PaginationQuery,
} from "@thecaringplace/open-pantry-contracts";
import { requestJson } from "@thecaringplace/open-pantry-api-client";
import { paginationSearchParams, type PagedResult } from "../shared/pagination.js";

export function listFacilitiesPage(query: PaginationQuery): Promise<PagedResult<Facility>> {
  return requestJson(`/api/facilities?${paginationSearchParams(query)}`, {
    parser: (data) => facilityListResponseSchema.parse(data),
  });
}

export function getFacility(id: string): Promise<Facility> {
  return requestJson(`/api/facilities/${encodeURIComponent(id)}`, {
    parser: (data) => facilitySchema.parse(data),
  });
}

export function createFacility(input: unknown): Promise<Facility> {
  const body = facilityDetailsSchema.parse(input);
  return requestJson("/api/facilities", {
    method: "POST",
    body: JSON.stringify(body),
    parser: (data) => facilitySchema.parse(data),
  });
}

export function updateFacility(id: string, input: unknown): Promise<Facility> {
  const body = facilityDetailsSchema.partial().parse(input);
  return requestJson(`/api/facilities/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
    parser: (data) => facilitySchema.parse(data),
  });
}

export function deleteFacility(id: string): Promise<void> {
  return requestJson(`/api/facilities/${encodeURIComponent(id)}`, {
    method: "DELETE",
    parser: () => undefined,
  });
}

export function generateTimeTrackerCode(id: string): Promise<{ setupCode: string }> {
  return requestJson(`/api/facilities/${encodeURIComponent(id)}/time-tracker-code`, {
    method: "POST",
    parser: (data) => timeTrackerSetupCodeResponseSchema.parse(data),
  });
}
