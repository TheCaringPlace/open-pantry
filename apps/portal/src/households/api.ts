import type { Household, PaginationQuery } from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { paginationApiParams, type PagedResult } from "../shared/pagination.js";
import type { paths } from "@thecaringplace/open-pantry-contracts/generated/api";

export type HouseholdDetails = NonNullable<
  paths["/api/households"]["post"]["requestBody"]
>["content"]["application/json"];
type HouseholdUpdate = NonNullable<
  paths["/api/households/{id}"]["patch"]["requestBody"]
>["content"]["application/json"];

export function listHouseholdsPage(query: PaginationQuery): Promise<PagedResult<Household>> {
  return pantryApiClient
    .GET("/api/households", { params: { query: paginationApiParams(query) } })
    .then(unwrapApiResponse);
}
export function getHousehold(id: string): Promise<Household> {
  return pantryApiClient
    .GET("/api/households/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}
export function createHousehold(input: HouseholdDetails): Promise<Household> {
  return pantryApiClient.POST("/api/households", { body: input }).then(unwrapApiResponse);
}
export function updateHousehold(id: string, input: HouseholdUpdate): Promise<Household> {
  return pantryApiClient
    .PATCH("/api/households/{id}", { params: { path: { id } }, body: input })
    .then(unwrapApiResponse);
}
export async function deleteHousehold(id: string): Promise<void> {
  await pantryApiClient
    .DELETE("/api/households/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}
