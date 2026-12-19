import {
  type PaginationQuery,
  type TimeEntry,
  type TimeEntryListItem,
  type TimeEntryCreateInput,
  type TimeEntryUpdateInput,
  type MyTimeEntryUpdateInput,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { paginationApiParams, type PagedResult } from "../shared/pagination.js";

type TimeEntryListQuery = PaginationQuery & { personId?: string };

export function listTimeEntries(
  query: TimeEntryListQuery,
): Promise<PagedResult<TimeEntryListItem>> {
  return pantryApiClient
    .GET("/api/time-entries", {
      params: {
        query: {
          ...paginationApiParams(query),
          ...(query.personId ? { personId: query.personId } : {}),
        },
      },
    })
    .then(unwrapApiResponse);
}

export function listMyTimeEntries(query: PaginationQuery): Promise<PagedResult<TimeEntryListItem>> {
  return pantryApiClient
    .GET("/api/me/time-entries", { params: { query: paginationApiParams(query) } })
    .then(unwrapApiResponse);
}

export function getMyTimeTotal(): Promise<{ totalHours: number }> {
  return pantryApiClient.GET("/api/me/time-entries/total").then(unwrapApiResponse);
}

export function getTimeEntryTotal(personId: string): Promise<{ totalHours: number }> {
  return pantryApiClient
    .GET("/api/time-entries/total", { params: { query: { personId } } })
    .then(unwrapApiResponse);
}

export function getTimeEntry(id: string): Promise<TimeEntry> {
  return pantryApiClient
    .GET("/api/time-entries/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}

export function getMyTimeEntry(id: string): Promise<TimeEntry> {
  return pantryApiClient
    .GET("/api/me/time-entries/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}

export function createTimeEntry(input: TimeEntryCreateInput): Promise<TimeEntry> {
  return pantryApiClient.POST("/api/time-entries", { body: input }).then(unwrapApiResponse);
}

export function createMyTimeEntry(input: TimeEntryCreateInput): Promise<TimeEntry> {
  return pantryApiClient.POST("/api/me/time-entries", { body: input }).then(unwrapApiResponse);
}

export function updateTimeEntry(id: string, input: TimeEntryUpdateInput): Promise<TimeEntry> {
  return pantryApiClient
    .PATCH("/api/time-entries/{id}", {
      params: { path: { id } },
      body: input,
    })
    .then(unwrapApiResponse);
}

export function updateMyTimeEntry(id: string, input: MyTimeEntryUpdateInput): Promise<TimeEntry> {
  return pantryApiClient
    .PATCH("/api/me/time-entries/{id}", {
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
    .DELETE("/api/me/time-entries/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}
