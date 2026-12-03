import {
  timeEntryDetailSchema,
  timeEntryDetailPatchSchema,
  timeEntryListResponseSchema,
  timeEntrySchema,
  timeEntryTotalResponseSchema,
  type PaginationQuery,
  type TimeEntry,
  type TimeEntryListItem,
} from "@thecaringplace/open-pantry-contracts";
import { requestJson } from "@thecaringplace/open-pantry-api-client";
import { paginationSearchParams, type PagedResult } from "../shared/pagination.js";

type TimeEntryListQuery = PaginationQuery & { volunteerId?: string };

export function listTimeEntries(
  query: TimeEntryListQuery,
): Promise<PagedResult<TimeEntryListItem>> {
  const searchParams = new URLSearchParams(paginationSearchParams(query));
  if (query.volunteerId) {
    searchParams.set("volunteerId", query.volunteerId);
  }
  return requestJson(`/api/time-entries?${searchParams}`, {
    parser: (data) => timeEntryListResponseSchema.parse(data),
  });
}

export function listMyTimeEntries(query: PaginationQuery): Promise<PagedResult<TimeEntryListItem>> {
  return requestJson(`/api/my-time-entries?${paginationSearchParams(query)}`, {
    parser: (data) => timeEntryListResponseSchema.parse(data),
  });
}

export function getMyTimeTotal(): Promise<{ totalHours: number }> {
  return requestJson("/api/my-time-total", {
    parser: (data) => timeEntryTotalResponseSchema.parse(data),
  });
}

export function getTimeEntry(id: string): Promise<TimeEntry> {
  return requestJson(`/api/time-entries/${encodeURIComponent(id)}`, {
    parser: (data) => timeEntrySchema.parse(data),
  });
}

export function getMyTimeEntry(id: string): Promise<TimeEntry> {
  return requestJson(`/api/my-time-entries/${encodeURIComponent(id)}`, {
    parser: (data) => timeEntrySchema.parse(data),
  });
}

export function createTimeEntry(input: unknown): Promise<TimeEntry> {
  const body = timeEntryDetailSchema.parse(input);
  return requestJson("/api/time-entries", {
    method: "POST",
    body: JSON.stringify(body),
    parser: (data) => timeEntrySchema.parse(data),
  });
}

export function createMyTimeEntry(input: unknown): Promise<TimeEntry> {
  const body = timeEntryDetailSchema.parse(input);
  return requestJson("/api/my-time-entries", {
    method: "POST",
    body: JSON.stringify(body),
    parser: (data) => timeEntrySchema.parse(data),
  });
}

export function updateTimeEntry(id: string, input: unknown): Promise<TimeEntry> {
  const body = timeEntryDetailPatchSchema.parse(input);
  return requestJson(`/api/time-entries/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
    parser: (data) => timeEntrySchema.parse(data),
  });
}

export function updateMyTimeEntry(id: string, input: unknown): Promise<TimeEntry> {
  const body = timeEntryDetailPatchSchema.parse(input);
  return requestJson(`/api/my-time-entries/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
    parser: (data) => timeEntrySchema.parse(data),
  });
}

export function deleteTimeEntry(id: string): Promise<void> {
  return requestJson(`/api/time-entries/${encodeURIComponent(id)}`, {
    method: "DELETE",
    parser: () => undefined,
  });
}

export function deleteMyTimeEntry(id: string): Promise<void> {
  return requestJson(`/api/my-time-entries/${encodeURIComponent(id)}`, {
    method: "DELETE",
    parser: () => undefined,
  });
}
