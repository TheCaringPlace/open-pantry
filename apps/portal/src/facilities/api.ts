import { type Facility, type PaginationQuery } from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { paginationApiParams, type PagedResult } from "../shared/pagination.js";
import type { paths } from "@thecaringplace/open-pantry-contracts/generated/api";

export type FacilityCreateInput = NonNullable<
  paths["/api/facilities"]["post"]["requestBody"]
>["content"]["application/json"];
export type FacilityUpdateInput = NonNullable<
  paths["/api/facilities/{facilityId}"]["patch"]["requestBody"]
>["content"]["application/json"];

export function listFacilitiesPage(query: PaginationQuery): Promise<PagedResult<Facility>> {
  return pantryApiClient
    .GET("/api/facilities", { params: { query: paginationApiParams(query) } })
    .then(unwrapApiResponse);
}

export function getFacility(id: string): Promise<Facility> {
  return pantryApiClient
    .GET("/api/facilities/{facilityId}", { params: { path: { facilityId: id } } })
    .then(unwrapApiResponse);
}

export function createFacility(input: FacilityCreateInput): Promise<Facility> {
  return pantryApiClient.POST("/api/facilities", { body: input }).then(unwrapApiResponse);
}

export function updateFacility(id: string, input: FacilityUpdateInput): Promise<Facility> {
  return pantryApiClient
    .PATCH("/api/facilities/{facilityId}", {
      params: { path: { facilityId: id } },
      body: input,
    })
    .then(unwrapApiResponse);
}

export function deleteFacility(id: string): Promise<void> {
  return pantryApiClient
    .DELETE("/api/facilities/{facilityId}", { params: { path: { facilityId: id } } })
    .then(unwrapApiResponse);
}

export function generateTimeTrackerCode(id: string): Promise<{ setupCode: string }> {
  return pantryApiClient
    .POST("/api/facilities/{facilityId}/time-tracker-code", {
      params: { path: { facilityId: id } },
    })
    .then(unwrapApiResponse);
}
