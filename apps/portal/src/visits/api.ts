import {
  visitEligibilityResponseSchema,
  visitListResponseSchema,
  visitSchema,
  type PaginationQuery,
  type Visit,
  type VisitEligibilityResponse,
  type VisitListItem,
} from "@thecaringplace/open-pantry-contracts";
import { requestJson } from "@thecaringplace/open-pantry-api-client";
import { paginationSearchParams, type PagedResult } from "../shared/pagination.js";

export async function listVisits(
  query: PaginationQuery & { clientId?: string },
): Promise<PagedResult<VisitListItem>> {
  const params = new URLSearchParams(paginationSearchParams(query));
  if (query.clientId) {
    params.set("clientId", query.clientId);
  }
  return requestJson(`/api/visits?${params}`, {
    parser: (data) => visitListResponseSchema.parse(data),
  });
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
  const params = new URLSearchParams({ clientId, occurredAt });
  for (const serviceId of serviceIds) {
    params.append("serviceIds", serviceId);
  }
  return requestJson(`/api/visits/eligibility?${params}`, {
    parser: (data) => visitEligibilityResponseSchema.parse(data),
  });
}

export async function getVisit(id: string): Promise<Visit> {
  const result = await requestJson(`/api/visits/${encodeURIComponent(id)}`, {
    parser: (data) => visitSchema.parse(data),
  });
  return result;
}

export async function createVisit(input: Visit): Promise<Visit> {
  return requestJson("/api/visits", {
    method: "POST",
    body: JSON.stringify(
      visitSchema
        .pick({
          occurredAt: true,
          performedByVolunteerId: true,
          status: true,
          legacyId: true,
          clientId: true,
          administrations: true,
          customFields: true,
        })
        .parse(input),
    ),
    parser: (data) => visitSchema.parse(data),
  });
}

export async function updateVisit(id: string, input: Visit): Promise<Visit> {
  return requestJson(`/api/visits/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(
      visitSchema
        .pick({
          occurredAt: true,
          performedByVolunteerId: true,
          status: true,
          legacyId: true,
          clientId: true,
          administrations: true,
          customFields: true,
        })
        .parse(input),
    ),
    parser: (data) => visitSchema.parse(data),
  });
}

export async function deleteVisit(id: string): Promise<void> {
  return requestJson(`/api/visits/${encodeURIComponent(id)}`, {
    method: "DELETE",
    parser: () => undefined,
  });
}
