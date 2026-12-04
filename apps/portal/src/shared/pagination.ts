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
  if (query.pageSize !== undefined) {
    params.set("pageSize", String(query.pageSize));
  }
  if (query.filters?.length) {
    params.set("filters", JSON.stringify(query.filters));
  }
  return params.toString();
}

export function paginationApiParams(query: PaginationQuery) {
  const filters = query.filters?.map(({ valueType, ...filter }) =>
    valueType === undefined ? filter : { ...filter, valueType },
  );
  return {
    ...(query.cursor ? { cursor: query.cursor } : {}),
    ...(query.search ? { search: query.search } : {}),
    ...(query.pageSize !== undefined ? { pageSize: query.pageSize } : {}),
    ...(filters?.length ? { filters } : {}),
  };
}

export async function fetchAllPages<T>(
  loadPage: PageLoader<T>,
  query: Omit<PaginationQuery, "cursor"> = { search: null },
  onProgress?: (loadedCount: number) => void,
): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const result = await loadPage({ ...query, cursor });
    items.push(...result.items);
    onProgress?.(items.length);
    cursor = result.cursor ?? null;
  } while (cursor);
  return items;
}
