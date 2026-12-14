import { keepPreviousData, useQuery, useQueryClient, type QueryKey } from "@tanstack/preact-query";
import { getQueryErrorMessage } from "@thecaringplace/open-pantry-query";
import { useCallback, useEffect, useState } from "preact/hooks";
import type { AdvancedFilter, PaginationQuery } from "@thecaringplace/open-pantry-contracts";
import { fetchAllPages, type PageLoader } from "../shared/pagination.js";

export type TableSort = {
  sortBy: string;
  sortDirection: "asc" | "desc";
  sortType: "text" | "number";
};

export function usePagedData<T>(
  queryKey: QueryKey,
  loadPage: PageLoader<T>,
  initialSearch = "",
  initialSort?: TableSort,
) {
  const [cursorHistory, setCursorHistory] = useState<(string | null)[]>([null]);
  const [search, setSearchValue] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [filters, setFiltersValue] = useState<AdvancedFilter[]>([]);
  const [page, setPage] = useState(1);
  const [sorting, setSortingValue] = useState<TableSort | undefined>(initialSort);
  const queryClient = useQueryClient();

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      if (search !== debouncedSearch) {
        setCursorHistory([null]);
        setPage(1);
        setDebouncedSearch(search);
      }
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [debouncedSearch, search]);

  const paginationQuery: PaginationQuery = {
    cursor: cursorHistory[page - 1] ?? null,
    search: debouncedSearch || null,
    ...(sorting ? sorting : {}),
    ...(filters.length ? { filters } : {}),
  };
  const queryResult = useQuery({
    queryKey: [...queryKey, "page", paginationQuery],
    queryFn: () => loadPage(paginationQuery),
    placeholderData: keepPreviousData,
  });
  const items = queryResult.data?.items ?? [];
  const nextCursor = queryResult.data?.cursor;

  const setSearch = useCallback((value: string) => {
    setSearchValue(value);
  }, []);
  const resetPage = useCallback(() => {
    setCursorHistory([null]);
    setPage(1);
  }, []);
  const setFilters = useCallback((value: AdvancedFilter[]) => {
    setFiltersValue(value);
    setCursorHistory([null]);
    setPage(1);
  }, []);
  const setSorting = useCallback((value: TableSort) => {
    setSortingValue(value);
    setCursorHistory([null]);
    setPage(1);
  }, []);
  const previous = useCallback(() => {
    setPage((current) => Math.max(1, current - 1));
  }, []);
  const next = useCallback(() => {
    if (!nextCursor) {
      return;
    }
    setCursorHistory((current) => [...current.slice(0, page), nextCursor]);
    setPage((current) => current + 1);
  }, [nextCursor, page]);
  const refetch = queryResult.refetch;
  const reload = useCallback(() => void refetch(), [refetch]);
  const loadAll = useCallback(
    async (onProgress?: (loadedCount: number) => void) => {
      const query: Omit<PaginationQuery, "cursor"> = {
        search: debouncedSearch || null,
        pageSize: 100,
        ...(sorting ? sorting : {}),
        ...(filters.length ? { filters } : {}),
      };
      const loadCachedPage: PageLoader<T> = (pageQuery) =>
        queryClient.fetchQuery({
          queryKey: [...queryKey, "page", pageQuery],
          queryFn: () => loadPage(pageQuery),
          staleTime: 0,
        });
      return fetchAllPages(loadCachedPage, query, onProgress);
    },
    [debouncedSearch, filters, loadPage, queryClient, queryKey, sorting],
  );

  return {
    items,
    search,
    setSearch,
    filters,
    setFilters,
    sorting,
    setSorting,
    page,
    hasPrevious: page > 1,
    hasNext: Boolean(nextCursor),
    previous,
    next,
    reload,
    loadAll,
    resetPage,
    loading: queryResult.isFetching,
    error: getQueryErrorMessage(queryResult.error, queryResult.isError, "Unable to load records."),
  };
}
