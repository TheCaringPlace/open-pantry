import {
  type PaginationQuery,
  type Visit,
  type VisitInput,
  type VisitEligibilityResponse,
  type VisitEligibilityQuery,
  type VisitIncomeBandPreviewRequest,
  type VisitIncomeBandPreviewResponse,
  type VisitListItem,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { paginationApiParams, type PagedResult } from "../shared/pagination.js";

export async function listVisits(
  query: PaginationQuery & { clientId?: string },
): Promise<PagedResult<VisitListItem>> {
  return pantryApiClient
    .GET("/api/visits", {
      params: {
        query: {
          ...paginationApiParams(query),
          ...(query.clientId ? { clientId: query.clientId } : {}),
        },
      },
    })
    .then(unwrapApiResponse);
}

export function getVisitEligibility({
  clientId,
  occurredAt,
  serviceIds,
}: VisitEligibilityQuery): Promise<VisitEligibilityResponse> {
  return pantryApiClient
    .GET("/api/visits/eligibility", {
      params: { query: { clientId, occurredAt, ...(serviceIds ? { serviceIds } : {}) } },
    })
    .then(unwrapApiResponse);
}

export async function previewVisitIncomeBand(
  input: VisitIncomeBandPreviewRequest,
): Promise<VisitIncomeBandPreviewResponse> {
  return pantryApiClient
    .POST("/api/visits/income-band-preview", { body: input })
    .then(unwrapApiResponse);
}

export async function getVisit(id: string): Promise<Visit> {
  return pantryApiClient
    .GET("/api/visits/{visitId}", { params: { path: { visitId: id } } })
    .then(unwrapApiResponse);
}

export async function createVisit(input: VisitInput): Promise<Visit> {
  return pantryApiClient.POST("/api/visits", { body: input }).then(unwrapApiResponse);
}

export async function updateVisit(id: string, input: VisitInput): Promise<Visit> {
  return pantryApiClient
    .PATCH("/api/visits/{visitId}", {
      params: { path: { visitId: id } },
      body: input,
    })
    .then(unwrapApiResponse);
}

export async function deleteVisit(id: string): Promise<void> {
  return pantryApiClient
    .DELETE("/api/visits/{visitId}", { params: { path: { visitId: id } } })
    .then(unwrapApiResponse);
}
