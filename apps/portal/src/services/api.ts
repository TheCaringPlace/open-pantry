import {
  type PaginationQuery,
  type ServiceDefinition,
  type ServiceCategory,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import type { paths } from "@thecaringplace/open-pantry-contracts/generated/api";
import { fetchAllPages, paginationApiParams, type PagedResult } from "../shared/pagination.js";

export type ServiceCategoryInput = NonNullable<
  paths["/api/service-categories"]["post"]["requestBody"]
>["content"]["application/json"];
export type ServiceCategoryUpdateInput = NonNullable<
  paths["/api/service-categories/{id}"]["patch"]["requestBody"]
>["content"]["application/json"];
export type ServiceDefinitionInput = NonNullable<
  paths["/api/services"]["post"]["requestBody"]
>["content"]["application/json"];
export type ServiceDefinitionUpdateInput = NonNullable<
  paths["/api/services/{id}"]["patch"]["requestBody"]
>["content"]["application/json"];

export function listServiceDefinitions(): Promise<ServiceDefinition[]> {
  return fetchAllPages(listServiceDefinitionsPage);
}

export function listServiceDefinitionsPage(
  query: PaginationQuery,
): Promise<PagedResult<ServiceDefinition>> {
  return pantryApiClient
    .GET("/api/services", { params: { query: paginationApiParams(query) } })
    .then(unwrapApiResponse);
}

export function listServiceCategories(): Promise<ServiceCategory[]> {
  return fetchAllPages(listServiceCategoriesPage);
}

export function listServiceCategoriesPage(
  query: PaginationQuery,
): Promise<PagedResult<ServiceCategory>> {
  return pantryApiClient
    .GET("/api/service-categories", { params: { query: paginationApiParams(query) } })
    .then(unwrapApiResponse);
}

export async function getServiceCategory(id: string): Promise<ServiceCategory> {
  const category = (await listServiceCategories()).find((item) => item.id === id);
  if (!category) {
    throw new Error("The requested service category was not found.");
  }
  return category;
}

export function createServiceCategory(input: ServiceCategoryInput): Promise<ServiceCategory> {
  return pantryApiClient.POST("/api/service-categories", { body: input }).then(unwrapApiResponse);
}

export function updateServiceCategory(
  id: string,
  input: ServiceCategoryUpdateInput,
): Promise<ServiceCategory> {
  return pantryApiClient
    .PATCH("/api/service-categories/{id}", {
      params: { path: { id } },
      body: input,
    })
    .then(unwrapApiResponse);
}

export function deleteServiceCategory(id: string): Promise<void> {
  return pantryApiClient
    .DELETE("/api/service-categories/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}

export function getServiceDefinition(id: string): Promise<ServiceDefinition> {
  return pantryApiClient
    .GET("/api/services/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}

export function createServiceDefinition(input: ServiceDefinitionInput): Promise<ServiceDefinition> {
  return pantryApiClient.POST("/api/services", { body: input }).then(unwrapApiResponse);
}

export function updateServiceDefinition(
  id: string,
  input: ServiceDefinitionUpdateInput,
): Promise<ServiceDefinition> {
  return pantryApiClient
    .PATCH("/api/services/{id}", {
      params: { path: { id } },
      body: input,
    })
    .then(unwrapApiResponse);
}

export function deleteServiceDefinition(id: string): Promise<void> {
  return pantryApiClient
    .DELETE("/api/services/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}
