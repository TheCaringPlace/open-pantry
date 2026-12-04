import { useCallback, useEffect, useState } from "preact/hooks";
import type { AdvancedFilter, PaginationQuery } from "@thecaringplace/open-pantry-contracts";
import { fetchAllPages, type PageLoader } from "../shared/pagination.js";

export function usePagedData<T>(loadPage: PageLoader<T>, initialSearch = "") {
  const [items, setItems] = useState<T[]>([]);
  const [nextCursor, setNextCursor] = useState<string>();
  const [cursorHistory, setCursorHistory] = useState<(string | null)[]>([null]);
  const [search, setSearchValue] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [filters, setFiltersValue] = useState<AdvancedFilter[]>([]);
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const query: PaginationQuery = {
      cursor: cursorHistory[page - 1] ?? null,
      search: debouncedSearch || null,
      ...(filters.length ? { filters } : {}),
    };
    void loadPage(query)
      .then((result) => {
        if (active) {
          setItems(result.items);
          setNextCursor(result.cursor);
        }
        return undefined;
      })
      .catch((reason: unknown) => {
        if (active) {
          setNextCursor(undefined);
          setError(reason instanceof Error ? reason.message : "Unable to load records.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [cursorHistory, debouncedSearch, filters, loadPage, page, reloadKey]);

  const setSearch = useCallback((value: string) => {
    setSearchValue(value);
    setCursorHistory([null]);
    setPage(1);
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
  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  const loadAll = useCallback(
    (onProgress?: (loadedCount: number) => void) =>
      fetchAllPages(
        loadPage,
        {
          search: debouncedSearch || null,
          pageSize: 100,
          ...(filters.length ? { filters } : {}),
        },
        onProgress,
      ),
    [debouncedSearch, filters, loadPage],
  );

  return {
    items,
    search,
    setSearch,
    filters,
    setFilters,
    page,
    hasPrevious: page > 1,
    hasNext: Boolean(nextCursor),
    previous,
    next,
    reload,
    loadAll,
    resetPage,
    loading: loading || search !== debouncedSearch,
    error,
  };
}
