import {
  type Client,
  type ClientListItem,
  type ClientHouseholdSearchResponse,
  type ClientListQuery,
  type Household,
  type PaginationQuery,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { paginationApiParams, type PagedResult } from "../shared/pagination.js";
import type { paths } from "@thecaringplace/open-pantry-contracts/generated/api";

export type HouseholdDetails = NonNullable<
  paths["/api/households"]["post"]["requestBody"]
>["content"]["application/json"];
export type ClientCreate = NonNullable<
  paths["/api/clients"]["post"]["requestBody"]
>["content"]["application/json"];
export type ClientUpdate = NonNullable<
  paths["/api/clients/{id}"]["patch"]["requestBody"]
>["content"]["application/json"];
type HouseholdUpdate = NonNullable<
  paths["/api/households/{id}"]["patch"]["requestBody"]
>["content"]["application/json"];

export function searchClientsAndHouseholdsByName(
  search: string,
): Promise<ClientHouseholdSearchResponse> {
  return pantryApiClient
    .GET("/api/directory-search", { params: { query: { search } } })
    .then(unwrapApiResponse);
}

export async function listClientsPage(
  query: ClientListQuery,
): Promise<PagedResult<ClientListItem>> {
  return pantryApiClient
    .GET("/api/clients", {
      params: {
        query: {
          ...paginationApiParams(query),
          ...(query.householdId ? { householdId: query.householdId } : {}),
        },
      },
    })
    .then(unwrapApiResponse);
}

export function getClient(clientId: string): Promise<Client> {
  return pantryApiClient
    .GET("/api/clients/{id}", { params: { path: { id: clientId } } })
    .then(unwrapApiResponse);
}

export function listHouseholdsPage(query: PaginationQuery): Promise<PagedResult<Household>> {
  return pantryApiClient
    .GET("/api/households", { params: { query: paginationApiParams(query) } })
    .then(unwrapApiResponse);
}

export function getHousehold(householdId: string): Promise<Household> {
  return pantryApiClient
    .GET("/api/households/{id}", { params: { path: { id: householdId } } })
    .then(unwrapApiResponse);
}

export function createHousehold(input: HouseholdDetails): Promise<Household> {
  return pantryApiClient
    .POST("/api/households", {
      body: input,
    })
    .then(unwrapApiResponse);
}

export function updateHousehold(householdId: string, input: HouseholdUpdate): Promise<Household> {
  return pantryApiClient
    .PATCH("/api/households/{id}", {
      params: { path: { id: householdId } },
      body: input,
    })
    .then(unwrapApiResponse);
}

export async function deleteHousehold(householdId: string): Promise<void> {
  await pantryApiClient
    .DELETE("/api/households/{id}", {
      params: { path: { id: householdId } },
    })
    .then(unwrapApiResponse);
}

export function createClient(input: ClientCreate): Promise<Client> {
  return pantryApiClient.POST("/api/clients", { body: input }).then(unwrapApiResponse);
}

export function updateClient(clientId: string, input: ClientUpdate): Promise<Client> {
  return pantryApiClient
    .PATCH("/api/clients/{id}", {
      params: { path: { id: clientId } },
      body: input,
    })
    .then(unwrapApiResponse);
}

export async function deleteClient(clientId: string): Promise<void> {
  await pantryApiClient
    .DELETE("/api/clients/{id}", {
      params: { path: { id: clientId } },
    })
    .then(unwrapApiResponse);
}
