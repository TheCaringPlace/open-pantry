import { useEffect, useState } from "preact/hooks";
import {
  financialSummaryQuerySchema,
  type FinancialSummaryRow,
} from "@thecaringplace/open-pantry-contracts";
import { Table } from "../components/Table.js";
import { getFinancialSummaries } from "../reports/api.js";
import {
  financialMonthLabel,
  financialMonthNames,
  financialMonthValue,
  financialMoneyFormat,
  financialTypes,
  type FinancialType,
} from "./financialSummaryUtils.js";

type Props = {
  active: boolean;
  refreshVersion: number;
  onError: (message: string | null) => void;
};

export function FinancialSummaryViewTab({ active, refreshVersion, onError }: Props) {
  const [yearText, setYearText] = useState(() => String(new Date().getFullYear()));
  const [month, setMonth] = useState("all");
  const [type, setType] = useState<"all" | FinancialType>("all");
  const [summaries, setSummaries] = useState<FinancialSummaryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const year = Number(yearText);
  const query = financialSummaryQuerySchema.safeParse({ year, type: "income" });
  const queryYear = query.success ? query.data.year : null;

  useEffect(() => {
    if (!active) {
      return () => {};
    }
    if (queryYear === null) {
      setLoading(false);
      setSummaries([]);
      return () => {};
    }
    let activeRequest = true;
    setLoading(true);
    void Promise.all(
      financialTypes.map((summaryType) =>
        getFinancialSummaries({ year: queryYear, type: summaryType }),
      ),
    )
      .then((loadedRows) => {
        if (activeRequest) {
          setSummaries(loadedRows.flat());
        }
        return undefined;
      })
      .catch((reason: unknown) => {
        if (activeRequest) {
          onError(reason instanceof Error ? reason.message : "Unable to load income and expenses.");
          setSummaries([]);
        }
      })
      .finally(() => {
        if (activeRequest) {
          setLoading(false);
        }
      });
    return () => {
      activeRequest = false;
    };
  }, [active, onError, queryYear, refreshVersion]);

  const visibleSummaries = summaries.filter(
    (row) => (month === "all" || row.month === month) && (type === "all" || row.type === type),
  );

  return (
    <>
      <h2 class="text-xl font-semibold text-slate-900">Saved records</h2>
      <div class="flex flex-wrap items-end gap-3">
        <label class="grid gap-1 text-sm font-semibold text-slate-700" for="view-summary-year">
          Year
          <input
            class="min-h-11 w-36 rounded-lg border border-slate-300 px-3 font-normal"
            max="9999"
            min="1900"
            onInput={(event) => {
              setYearText(event.currentTarget.value);
              onError(null);
            }}
            required
            step="1"
            type="number"
            value={yearText}
            id="view-summary-year"
          />
        </label>
        <label class="grid gap-1 text-sm font-semibold text-slate-700" for="view-summary-month">
          Month
          <select
            class="min-h-11 rounded-lg border border-slate-300 bg-white px-3 font-normal"
            id="view-summary-month"
            onChange={(event) => setMonth(event.currentTarget.value)}
            value={month}
          >
            <option value="all">All months</option>
            {financialMonthNames.map((name, index) => (
              <option key={name} value={financialMonthValue(index)}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label class="grid gap-1 text-sm font-semibold text-slate-700" for="view-summary-type">
          Type
          <select
            class="min-h-11 rounded-lg border border-slate-300 bg-white px-3 font-normal"
            id="view-summary-type"
            onChange={(event) => {
              const value = event.currentTarget.value;
              setType(value === "income" || value === "expense" ? value : "all");
            }}
            value={type}
          >
            <option value="all">All types</option>
            <option value="income">Income</option>
            <option value="expense">Expense</option>
          </select>
        </label>
      </div>
      {loading ? (
        <p class="text-sm text-slate-500">Loading records for {yearText}…</p>
      ) : !query.success ? (
        <p class="text-sm text-amber-800">Enter a year from 1900 to 9999 to load records.</p>
      ) : (
        <Table wrapperClass="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
            <tr>
              <th class="whitespace-nowrap px-4 py-3" scope="col">
                Month
              </th>
              <th class="whitespace-nowrap px-4 py-3" scope="col">
                Type
              </th>
              <th class="whitespace-nowrap px-4 py-3" scope="col">
                Category
              </th>
              <th class="whitespace-nowrap px-4 py-3" scope="col">
                Name
              </th>
              <th class="whitespace-nowrap px-4 py-3 text-right" scope="col">
                Amount
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            {visibleSummaries.length ? (
              visibleSummaries.map((row) => (
                <tr key={`${row.year}-${row.month}-${row.type}-${row.category}-${row.name}`}>
                  <td class="whitespace-nowrap px-4 py-3">{financialMonthLabel(row.month)}</td>
                  <td class="whitespace-nowrap px-4 py-3">{row.type}</td>
                  <td class="whitespace-nowrap px-4 py-3">{row.category}</td>
                  <td class="whitespace-nowrap px-4 py-3">{row.name}</td>
                  <td class="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                    {financialMoneyFormat.format(row.value)}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td class="px-4 py-5 text-slate-500" colSpan={5}>
                  {summaries.length
                    ? "No records match the selected filters."
                    : `No financial records have been imported for ${year}.`}
                </td>
              </tr>
            )}
          </tbody>
        </Table>
      )}
    </>
  );
}
