import {
  type PaginationQuery,
  type ServiceDefinition,
  type ServiceCategory,
  type ServiceCategoryCreateInput,
  type ServiceCategoryUpdateInput,
  type ServiceDefinitionCreateInput,
  type ServiceDefinitionUpdateInput,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { fetchAllPages, paginationApiParams, type PagedResult } from "../shared/pagination.js";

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
    .GET("/api/services/categories", { params: { query: paginationApiParams(query) } })
    .then(unwrapApiResponse);
}

export async function getServiceCategory(id: string): Promise<ServiceCategory> {
  const category = (await listServiceCategories()).find((item) => item.id === id);
  if (!category) {
    throw new Error("The requested service category was not found.");
  }
  return category;
}

export function createServiceCategory(input: ServiceCategoryCreateInput): Promise<ServiceCategory> {
  return pantryApiClient.POST("/api/services/categories", { body: input }).then(unwrapApiResponse);
}

export function updateServiceCategory(
  id: string,
  input: ServiceCategoryUpdateInput,
): Promise<ServiceCategory> {
  return pantryApiClient
    .PATCH("/api/services/categories/{id}", {
      params: { path: { id } },
      body: input,
    })
    .then(unwrapApiResponse);
}

export function deleteServiceCategory(id: string): Promise<void> {
  return pantryApiClient
    .DELETE("/api/services/categories/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}

export function getServiceDefinition(id: string): Promise<ServiceDefinition> {
  return pantryApiClient
    .GET("/api/services/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}

export function createServiceDefinition(
  input: ServiceDefinitionCreateInput,
): Promise<ServiceDefinition> {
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
