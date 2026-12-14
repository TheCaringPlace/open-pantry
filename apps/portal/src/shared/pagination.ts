import type { PaginationQuery } from "@thecaringplace/open-pantry-contracts";

export interface PagedResult<T> {
  items: T[];
  cursor?: string | undefined;
}

export type PageLoader<T> = (query: PaginationQuery) => Promise<PagedResult<T>>;

export function paginationApiParams(query: PaginationQuery) {
  const filters = query.filters?.map(({ valueType, ...filter }) =>
    valueType === undefined ? filter : { ...filter, valueType },
  );
  return {
    ...(query.cursor ? { cursor: query.cursor } : {}),
    ...(query.search ? { search: query.search } : {}),
    ...(query.pageSize !== undefined ? { pageSize: query.pageSize } : {}),
    ...(query.sortBy ? { sortBy: query.sortBy } : {}),
    ...(query.sortDirection ? { sortDirection: query.sortDirection } : {}),
    ...(query.sortType ? { sortType: query.sortType } : {}),
    ...(filters?.length ? { filters } : {}),
  };
}

export function paginationApiParamsWithoutSort(query: PaginationQuery) {
  const params = paginationApiParams(query);
  return {
    ...(params.cursor ? { cursor: params.cursor } : {}),
    ...(params.search ? { search: params.search } : {}),
    ...(params.pageSize !== undefined ? { pageSize: params.pageSize } : {}),
    ...(params.sortDirection ? { sortDirection: params.sortDirection } : {}),
    ...(params.filters ? { filters: params.filters } : {}),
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
