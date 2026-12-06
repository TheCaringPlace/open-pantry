import { useEffect, useState } from "preact/hooks";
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
  const [summaries, setSummaries] = useState<FinancialSummaryRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let activeRequest = false;
    if (!active) {
      if (finishLoadingWhenInactive) {
        setLoading(false);
      }
    } else if (queryYear === null) {
      setLoading(false);
      setSummaries([]);
    } else {
      activeRequest = true;
      setLoading(true);
      void Promise.all(
        financialTypes.map((type) => getFinancialSummaries({ year: queryYear, type })),
      )
        .then((loadedRows) => {
          if (activeRequest) {
            setSummaries(loadedRows.flat());
          }
          return undefined;
        })
        .catch((reason: unknown) => {
          if (activeRequest) {
            onError(
              reason instanceof Error ? reason.message : "Unable to load income and expenses.",
            );
            setSummaries([]);
          }
        })
        .finally(() => {
          if (activeRequest) {
            setLoading(false);
          }
        });
    }

    return () => {
      activeRequest = false;
    };
  }, [active, finishLoadingWhenInactive, onError, queryYear, refreshKey]);

  return { summaries, setSummaries, loading };
}
