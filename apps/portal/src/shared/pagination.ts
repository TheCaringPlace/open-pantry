import type { PaginationQuery } from "@thecaringplace/open-pantry-contracts";

export interface PagedResult<T> {
  items: T[];
  cursor?: string | undefined;
}

export type PageLoader<T> = (query: PaginationQuery) => Promise<PagedResult<T>>;

export function paginationSearchParams(query: PaginationQuery): string {
  const params = new URLSearchParams();
  if (query.cursor) {
    params.set("cursor", query.cursor);
  }
  if (query.search) {
    params.set("search", query.search);
  }
  if (query.filters?.length) {
    params.set("filters", JSON.stringify(query.filters));
  }
  return params.toString();
}

export function paginationApiParams(query: PaginationQuery) {
  return {
    ...(query.cursor ? { cursor: query.cursor } : {}),
    ...(query.search ? { search: query.search } : {}),
    ...(query.filters?.length ? { filters: query.filters } : {}),
  };
}

export async function fetchAllPages<T>(loadPage: PageLoader<T>): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const result = await loadPage({ cursor, search: null });
    items.push(...result.items);
    cursor = result.cursor ?? null;
  } while (cursor);
  return items;
}
