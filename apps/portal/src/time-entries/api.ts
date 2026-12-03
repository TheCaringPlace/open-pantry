import {
  type PaginationQuery,
  type TimeEntry,
  type TimeEntryListItem,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { paginationApiParams, type PagedResult } from "../shared/pagination.js";
import type { paths } from "@thecaringplace/open-pantry-contracts/generated/api";

type TimeEntryListQuery = PaginationQuery & { volunteerId?: string };
export type TimeEntryCreateInput = NonNullable<
  paths["/api/time-entries"]["post"]["requestBody"]
>["content"]["application/json"];
export type TimeEntryUpdateInput = NonNullable<
  paths["/api/time-entries/{id}"]["patch"]["requestBody"]
>["content"]["application/json"];

export function listTimeEntries(
  query: TimeEntryListQuery,
): Promise<PagedResult<TimeEntryListItem>> {
  return pantryApiClient
    .GET("/api/time-entries", {
      params: {
        query: {
          ...paginationApiParams(query),
          ...(query.volunteerId ? { volunteerId: query.volunteerId } : {}),
        },
      },
    })
    .then(unwrapApiResponse);
}

export function listMyTimeEntries(query: PaginationQuery): Promise<PagedResult<TimeEntryListItem>> {
  return pantryApiClient
    .GET("/api/my-time-entries", { params: { query: paginationApiParams(query) } })
    .then(unwrapApiResponse);
}

export function getMyTimeTotal(): Promise<{ totalHours: number }> {
  return pantryApiClient.GET("/api/my-time-total").then(unwrapApiResponse);
}

export function getTimeEntry(id: string): Promise<TimeEntry> {
  return pantryApiClient
    .GET("/api/time-entries/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}

export function getMyTimeEntry(id: string): Promise<TimeEntry> {
  return pantryApiClient
    .GET("/api/my-time-entries/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}

export function createTimeEntry(input: TimeEntryCreateInput): Promise<TimeEntry> {
  return pantryApiClient.POST("/api/time-entries", { body: input }).then(unwrapApiResponse);
}

export function createMyTimeEntry(input: TimeEntryCreateInput): Promise<TimeEntry> {
  return pantryApiClient.POST("/api/my-time-entries", { body: input }).then(unwrapApiResponse);
}

export function updateTimeEntry(id: string, input: TimeEntryUpdateInput): Promise<TimeEntry> {
  return pantryApiClient
    .PATCH("/api/time-entries/{id}", {
      params: { path: { id } },
      body: input,
    })
    .then(unwrapApiResponse);
}

export function updateMyTimeEntry(id: string, input: TimeEntryUpdateInput): Promise<TimeEntry> {
  return pantryApiClient
    .PATCH("/api/my-time-entries/{id}", {
      params: { path: { id } },
      body: input,
    })
    .then(unwrapApiResponse);
}

export function deleteTimeEntry(id: string): Promise<void> {
  return pantryApiClient
    .DELETE("/api/time-entries/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}

export function deleteMyTimeEntry(id: string): Promise<void> {
  return pantryApiClient
    .DELETE("/api/my-time-entries/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}
