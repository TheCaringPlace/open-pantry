import { useEffect } from "preact/hooks";
import { useQuery, useQueryClient } from "@tanstack/preact-query";
import type { FinancialSummaryRow } from "@thecaringplace/open-pantry-contracts";
import { getFinancialSummaries } from "../reports/api.js";
import { financialTypes } from "./financialSummaryUtils.js";

type Options = {
  active: boolean;
  queryYear: number | null;
  onError: (message: string | null) => void;
  refreshKey?: number;
  finishLoadingWhenInactive?: boolean;
};

export function useFinancialSummaryRows({
  active,
  queryYear,
  onError,
  refreshKey = 0,
  finishLoadingWhenInactive = false,
}: Options) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["financial-summaries", queryYear],
    queryFn: async () => {
      if (queryYear === null) {
        return [];
      }
      const loadedRows = await Promise.all(
        financialTypes.map((type) => getFinancialSummaries({ year: queryYear, type })),
      );
      return loadedRows.flat();
    },
    enabled: active && queryYear !== null,
  });

  useEffect(() => {
    if (refreshKey > 0) {
      void queryClient.invalidateQueries({ queryKey: ["financial-summaries", queryYear] });
    }
  }, [queryClient, queryYear, refreshKey]);

  useEffect(() => {
    if (query.isError) {
      onError(
        query.error instanceof Error ? query.error.message : "Unable to load income and expenses.",
      );
    }
  }, [onError, query.error, query.isError]);

  return {
    summaries: query.data ?? [],
    setSummaries: (summaries: FinancialSummaryRow[]) => {
      if (queryYear !== null) {
        queryClient.setQueryData(["financial-summaries", queryYear], summaries);
      }
    },
    loading:
      active && queryYear !== null
        ? query.isPending || query.isFetching
        : !finishLoadingWhenInactive && queryYear !== null,
  };
}
