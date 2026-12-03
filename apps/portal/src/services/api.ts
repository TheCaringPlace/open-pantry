import {
  serviceDefinitionFieldsSchema,
  serviceDefinitionListResponseSchema,
  serviceDefinitionSchema,
  serviceCategoryListResponseSchema,
  serviceCategorySchema,
  type PaginationQuery,
  type ServiceDefinition,
  type ServiceCategory,
} from "@thecaringplace/open-pantry-contracts";
import { requestJson } from "@thecaringplace/open-pantry-api-client";
import { z } from "zod";
import { fetchAllPages, paginationSearchParams, type PagedResult } from "../shared/pagination.js";

const serviceCategoryFieldsSchema = serviceCategorySchema.omit({
  id: true,
  createdAt: true,
  createdBy: true,
  updatedAt: true,
  updatedBy: true,
});

export type ServiceCategoryInput = z.input<typeof serviceCategoryFieldsSchema>;

export function listServiceDefinitions(): Promise<ServiceDefinition[]> {
  return fetchAllPages(listServiceDefinitionsPage);
}

export function listServiceDefinitionsPage(
  query: PaginationQuery,
): Promise<PagedResult<ServiceDefinition>> {
  return requestJson(`/api/services?${paginationSearchParams(query)}`, {
    parser: (data) => serviceDefinitionListResponseSchema.parse(data),
  });
}

export function listServiceCategories(): Promise<ServiceCategory[]> {
  return fetchAllPages(listServiceCategoriesPage);
}

export function listServiceCategoriesPage(
  query: PaginationQuery,
): Promise<PagedResult<ServiceCategory>> {
  return requestJson(`/api/service-categories?${paginationSearchParams(query)}`, {
    parser: (data) => serviceCategoryListResponseSchema.parse(data),
  });
}

export async function getServiceCategory(id: string): Promise<ServiceCategory> {
  const category = (await listServiceCategories()).find((item) => item.id === id);
  if (!category) {
    throw new Error("The requested service category was not found.");
  }
  return category;
}

export function createServiceCategory(input: ServiceCategoryInput): Promise<ServiceCategory> {
  const body = serviceCategoryFieldsSchema.parse(input);
  return requestJson("/api/service-categories", {
    method: "POST",
    body: JSON.stringify(body),
    parser: (data) => serviceCategorySchema.parse(data),
  });
}

export function updateServiceCategory(
  id: string,
  input: Partial<ServiceCategoryInput>,
): Promise<ServiceCategory> {
  const body = serviceCategoryFieldsSchema.partial().parse(input);
  return requestJson(`/api/service-categories/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
    parser: (data) => serviceCategorySchema.parse(data),
  });
}

export function deleteServiceCategory(id: string): Promise<void> {
  return requestJson(`/api/service-categories/${encodeURIComponent(id)}`, {
    method: "DELETE",
    parser: () => undefined,
  });
}

export function getServiceDefinition(id: string): Promise<ServiceDefinition> {
  return requestJson(`/api/services/${encodeURIComponent(id)}`, {
    parser: (data) => serviceDefinitionSchema.parse(data),
  });
}

export function createServiceDefinition(
  input: z.input<typeof serviceDefinitionFieldsSchema>,
): Promise<ServiceDefinition> {
  const body = serviceDefinitionFieldsSchema.parse(input);
  return requestJson("/api/services", {
    method: "POST",
    body: JSON.stringify(body),
    parser: (data) => serviceDefinitionSchema.parse(data),
  });
}

export function updateServiceDefinition(
  id: string,
  input: Partial<z.input<typeof serviceDefinitionFieldsSchema>>,
): Promise<ServiceDefinition> {
  const body = serviceDefinitionFieldsSchema.partial().parse(input);
  return requestJson(`/api/services/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
    parser: (data) => serviceDefinitionSchema.parse(data),
  });
}

export function deleteServiceDefinition(id: string): Promise<void> {
  return requestJson(`/api/services/${encodeURIComponent(id)}`, {
    method: "DELETE",
    parser: () => undefined,
  });
}
