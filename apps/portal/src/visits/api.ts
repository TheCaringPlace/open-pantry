import {
  type PaginationQuery,
  type Visit,
  type VisitEligibilityResponse,
  type VisitIncomeBandPreviewRequest,
  type VisitIncomeBandPreviewResponse,
  type VisitListItem,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { paginationApiParams, type PagedResult } from "../shared/pagination.js";
import type { paths } from "@thecaringplace/open-pantry-contracts/generated/api";

export type VisitCreateInput = NonNullable<
  paths["/api/visits"]["post"]["requestBody"]
>["content"]["application/json"];
export type VisitUpdateInput = NonNullable<
  paths["/api/visits/{visitId}"]["patch"]["requestBody"]
>["content"]["application/json"];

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
}: {
  clientId: string;
  occurredAt: string;
  serviceIds: string[];
}): Promise<VisitEligibilityResponse> {
  return pantryApiClient
    .GET("/api/visits/eligibility", { params: { query: { clientId, occurredAt, serviceIds } } })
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

export async function createVisit(input: VisitCreateInput): Promise<Visit> {
  return pantryApiClient.POST("/api/visits", { body: input }).then(unwrapApiResponse);
}

export async function updateVisit(id: string, input: VisitUpdateInput): Promise<Visit> {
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
