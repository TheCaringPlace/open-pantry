import {
  type Facility,
  type FacilityCreateInput,
  type FacilityUpdateInput,
  type PaginationQuery,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { paginationApiParams, type PagedResult } from "../shared/pagination.js";
export const listFacilitiesPage = (query: PaginationQuery): Promise<PagedResult<Facility>> =>
  pantryApiClient
    .GET("/api/facilities", { params: { query: paginationApiParams(query) } })
    .then(unwrapApiResponse);

export const getFacility = (id: string): Promise<Facility> =>
  pantryApiClient
    .GET("/api/facilities/{facilityId}", { params: { path: { facilityId: id } } })
    .then(unwrapApiResponse);

export const createFacility = (input: FacilityCreateInput): Promise<Facility> =>
  pantryApiClient.POST("/api/facilities", { body: input }).then(unwrapApiResponse);

export const updateFacility = (id: string, input: FacilityUpdateInput): Promise<Facility> =>
  pantryApiClient
    .PATCH("/api/facilities/{facilityId}", {
      params: { path: { facilityId: id } },
      body: input,
    })
    .then(unwrapApiResponse);

export const deleteFacility = (id: string): Promise<void> =>
  pantryApiClient
    .DELETE("/api/facilities/{facilityId}", { params: { path: { facilityId: id } } })
    .then(unwrapApiResponse);

export const generateTimeTrackerCode = (id: string): Promise<{ setupCode: string }> =>
  pantryApiClient
    .POST("/api/facilities/{facilityId}/time-tracker-code", {
      params: { path: { facilityId: id } },
    })
    .then(unwrapApiResponse);
