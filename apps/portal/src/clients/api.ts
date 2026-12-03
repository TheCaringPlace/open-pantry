import {
  clientCreateSchema,
  clientListResponseSchema,
  clientSchema,
  clientUpdateSchema,
  householdDetailsSchema,
  householdListResponseSchema,
  householdSchema,
  clientHouseholdSearchResponseSchema,
  type Client,
  type ClientListItem,
  type ClientHouseholdSearchResponse,
  type ClientListQuery,
  type ClientCreate,
  type ClientUpdate,
  type Household,
  type PaginationQuery,
} from "@thecaringplace/open-pantry-contracts";
import { requestJson } from "@thecaringplace/open-pantry-api-client";
import type { z } from "zod";
import { paginationSearchParams, type PagedResult } from "../shared/pagination.js";

type HouseholdDetails = z.input<typeof householdDetailsSchema>;

export function searchClientsAndHouseholdsByName(
  search: string,
): Promise<ClientHouseholdSearchResponse> {
  const searchParams = new URLSearchParams({ search });
  return requestJson(`/api/directory-search?${searchParams}`, {
    parser: (data) => clientHouseholdSearchResponseSchema.parse(data),
  });
}

export async function listClientsPage(
  query: ClientListQuery,
): Promise<PagedResult<ClientListItem>> {
  const searchParams = new URLSearchParams(paginationSearchParams(query));
  if (query.householdId) {
    searchParams.set("householdId", query.householdId);
  }
  return requestJson(`/api/clients?${searchParams}`, {
    parser: (data) => clientListResponseSchema.parse(data),
  });
}

export function getClient(clientId: string): Promise<Client> {
  return requestJson(`/api/clients/${encodeURIComponent(clientId)}`, {
    parser: (data) => clientSchema.parse(data),
  });
}

export function listHouseholdsPage(query: PaginationQuery): Promise<PagedResult<Household>> {
  return requestJson(`/api/households?${paginationSearchParams(query)}`, {
    parser: (data) => householdListResponseSchema.parse(data),
  });
}

export function getHousehold(householdId: string): Promise<Household> {
  return requestJson(`/api/households/${encodeURIComponent(householdId)}`, {
    parser: (data) => householdSchema.parse(data),
  });
}

export function createHousehold(input: HouseholdDetails): Promise<Household> {
  return requestJson("/api/households", {
    method: "POST",
    body: JSON.stringify(householdDetailsSchema.parse(input)),
    parser: (data) => householdSchema.parse(data),
  });
}

export function updateHousehold(
  householdId: string,
  input: Partial<HouseholdDetails>,
): Promise<Household> {
  return requestJson(`/api/households/${encodeURIComponent(householdId)}`, {
    method: "PATCH",
    body: JSON.stringify(householdDetailsSchema.partial().parse(input)),
    parser: (data) => householdSchema.parse(data),
  });
}

export async function deleteHousehold(householdId: string): Promise<void> {
  await requestJson(`/api/households/${encodeURIComponent(householdId)}`, {
    method: "DELETE",
    parser: () => undefined,
  });
}

export function createClient(input: ClientCreate): Promise<Client> {
  return requestJson("/api/clients", {
    method: "POST",
    body: JSON.stringify(clientCreateSchema.parse(input)),
    parser: (data) => clientSchema.parse(data),
  });
}

export function updateClient(clientId: string, input: ClientUpdate): Promise<Client> {
  return requestJson(`/api/clients/${encodeURIComponent(clientId)}`, {
    method: "PATCH",
    body: JSON.stringify(clientUpdateSchema.parse(input)),
    parser: (data) => clientSchema.parse(data),
  });
}

export async function deleteClient(clientId: string): Promise<void> {
  await requestJson(`/api/clients/${encodeURIComponent(clientId)}`, {
    method: "DELETE",
    parser: () => undefined,
  });
}
