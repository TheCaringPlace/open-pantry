import { useEffect, useState } from "preact/hooks";
import {
  financialSummaryQuerySchema,
  financialSummaryRowsSchema,
  type FinancialBudgets,
  type FinancialCategories,
  type FinancialSummaryRow,
} from "@thecaringplace/open-pantry-contracts";
import { Button } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { getFinancialSummaries, importFinancialSummaries } from "../reports/api.js";
import {
  financialAmountKey,
  financialMonthLabel,
  financialMonthNames,
  financialMonthValue,
  financialMoneyFormat,
  financialTypes,
  getFinancialDefinitions,
  groupFinancialDefinitions,
  type FinancialDefinition,
} from "./financialSummaryUtils.js";

const currentYear = new Date().getFullYear();
const currentMonth = String(new Date().getMonth() + 1).padStart(2, "0");

type Props = {
  active: boolean;
  categories: FinancialCategories | null;
  budgets: FinancialBudgets | null;
  settingsLoading: boolean;
  onError: (message: string | null) => void;
  onSaved: (message: string) => void;
};

type AmountEntry = {
  definition: FinancialDefinition;
  amount: string;
  invalid: boolean;
  row?: FinancialSummaryRow;
};

export function FinancialSummaryEditTab({
  active,
  categories,
  budgets,
  settingsLoading,
  onError,
  onSaved,
}: Props) {
  const [yearText, setYearText] = useState(String(currentYear));
  const [month, setMonth] = useState(currentMonth);
  const [summaries, setSummaries] = useState<FinancialSummaryRow[]>([]);
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const year = Number(yearText);
  const query = financialSummaryQuerySchema.safeParse({ year, type: "income" });
  const queryYear = query.success ? query.data.year : null;
  const definitions = getFinancialDefinitions(year, month, categories, budgets);

  function amountFor(definition: FinancialDefinition): string {
    const key = financialAmountKey(year, month, definition);
    if (Object.hasOwn(amountDrafts, key)) {
      return amountDrafts[key] ?? "";
    }
    const saved = summaries.find(
      (row) =>
        row.year === year &&
        row.month === month &&
        row.type === definition.type &&
        row.category === definition.category &&
        row.name === definition.name,
    );
    return saved ? String(saved.value) : "";
  }

  const entries = definitions.flatMap<AmountEntry>((definition) => {
    const amount = amountFor(definition).trim();
    if (!amount) {
      return [];
    }
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) {
      return [{ definition, amount, invalid: true }];
    }
    return [
      {
        definition,
        amount,
        invalid: false,
        row: {
          year,
          month,
          type: definition.type,
          category: definition.category,
          name: definition.name,
          value: Number(amount),
        } satisfies FinancialSummaryRow,
      },
    ];
  });
  const invalidAmounts = entries.filter((entry) => entry.invalid);
  const parsedRows = entries.flatMap((entry) => (entry.row ? [entry.row] : []));

  useEffect(() => {
    if (!active) {
      setLoading(false);
      return () => {};
    }
    if (queryYear === null) {
      setLoading(false);
      setSummaries([]);
      return () => {};
    }
    let activeRequest = true;
    setLoading(true);
    void Promise.all(financialTypes.map((type) => getFinancialSummaries({ year: queryYear, type })))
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
  }, [active, onError, queryYear]);

  function updateAmount(definition: FinancialDefinition, value: string) {
    setAmountDrafts((current) => ({
      ...current,
      [financialAmountKey(year, month, definition)]: value,
    }));
    onError(null);
  }

  async function saveMonth(event: Event) {
    event.preventDefault();
    onError(null);
    if (!query.success) {
      onError("Enter a year from 1900 to 9999 before saving.");
      return;
    }
    if (settingsLoading || !categories || !budgets) {
      onError("Financial categories and budgets are still loading. Try again in a moment.");
      return;
    }
    if (invalidAmounts.length) {
      onError("Enter amounts with no more than two decimal places before saving.");
      return;
    }
    if (!parsedRows.length) {
      onError(
        `Enter at least one amount before saving ${financialMonthLabel(month).toLowerCase()}.`,
      );
      return;
    }
    const parsed = financialSummaryRowsSchema.safeParse(parsedRows);
    if (!parsed.success) {
      onError(parsed.error.issues[0]?.message ?? "Check the amounts and try again.");
      return;
    }

    setWorking(true);
    try {
      const result = await importFinancialSummaries(parsed.data);
      const refreshed = await Promise.all(
        financialTypes.map((type) => getFinancialSummaries({ year: query.data.year, type })),
      );
      setSummaries(refreshed.flat());
      setAmountDrafts((current) => {
        const next = { ...current };
        for (const row of parsed.data) {
          delete next[financialAmountKey(row.year, row.month, row)];
        }
        return next;
      });
      onSaved(
        `Saved ${result.imported} record${result.imported === 1 ? "" : "s"} for ${financialMonthLabel(month)}. Matching records were updated.`,
      );
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Unable to save financial records.");
    } finally {
      setWorking(false);
    }
  }

  const total = parsedRows.reduce((sum, row) => sum + row.value, 0);

  return (
    <AdminCard class="space-y-5">
      <form class="space-y-5" onSubmit={(event) => void saveMonth(event)}>
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 class="text-xl font-semibold text-slate-900">Monthly and annual actuals</h2>
          </div>
          <div class="flex flex-wrap items-end gap-3">
            <label class="grid gap-1 text-sm font-semibold text-slate-700" for="summary-year">
              Year
              <input
                class="min-h-11 w-36 rounded-lg border border-slate-300 px-3 font-normal"
                disabled={working}
                id="summary-year"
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
              />
            </label>
            <label class="grid gap-1 text-sm font-semibold text-slate-700" for="summary-month">
              Period
              <select
                class="min-h-11 rounded-lg border border-slate-300 bg-white px-3 font-normal"
                disabled={working}
                id="summary-month"
                onChange={(event) => {
                  setMonth(event.currentTarget.value);
                  onError(null);
                }}
                value={month}
              >
                <option value="00">All year</option>
                {financialMonthNames.map((name, index) => (
                  <option key={name} value={financialMonthValue(index)}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {loading || settingsLoading ? (
          <p class="text-sm text-slate-500">Loading financial records and budget categories…</p>
        ) : !query.success ? (
          <p class="text-sm text-amber-800">Enter a year from 1900 to 9999 to edit records.</p>
        ) : (
          <div class="grid gap-5 md:grid-cols-2">
            {financialTypes.map((type) => {
              const groups = groupFinancialDefinitions(definitions, type);
              const typeTotal = parsedRows
                .filter((row) => row.type === type)
                .reduce((sum, row) => sum + row.value, 0);
              return (
                <section
                  aria-labelledby={`actuals-${type}-heading`}
                  class="space-y-4 rounded-xl border border-slate-200 bg-white p-4"
                  key={type}
                >
                  <div class="flex items-baseline justify-between gap-3 border-b border-slate-200 pb-3">
                    <h2 class="text-xl font-semibold text-slate-900" id={`actuals-${type}-heading`}>
                      {type === "income" ? "Income" : "Expenses"}
                    </h2>
                    <p class="text-sm font-semibold tabular-nums text-slate-700">
                      Total {financialMoneyFormat.format(typeTotal)}
                    </p>
                  </div>
                  {groups.map((group) => {
                    const categoryTotal = group.items.reduce((sum, definition) => {
                      const value = Number(amountFor(definition));
                      return Number.isFinite(value) ? sum + value : sum;
                    }, 0);
                    return (
                      <section class="space-y-2" key={`${type}-${group.category}`}>
                        <div class="flex items-baseline justify-between gap-3">
                          <h3 class="font-semibold text-slate-800">{group.category}</h3>
                          <span class="text-sm tabular-nums text-slate-600">
                            {financialMoneyFormat.format(categoryTotal)}
                          </span>
                        </div>
                        <div class="divide-y divide-slate-100 rounded-lg border border-slate-200">
                          {group.items.map((definition) => {
                            const amount = amountFor(definition);
                            const invalid =
                              Boolean(amount.trim()) && !/^\d+(?:\.\d{1,2})?$/.test(amount.trim());
                            return (
                              <label
                                class="flex items-center justify-between gap-3 px-3 py-2 text-sm text-slate-700"
                                key={`${definition.category}\u0000${definition.name}`}
                              >
                                <span>{definition.name}</span>
                                <span class="relative shrink-0">
                                  <span
                                    aria-hidden="true"
                                    class="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"
                                  >
                                    $
                                  </span>
                                  <input
                                    aria-label={`${type === "income" ? "Income" : "Expense"} ${definition.category} ${definition.name} amount`}
                                    class={`min-h-10 w-36 rounded-md border py-2 pl-6 pr-2 text-right tabular-nums outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 ${invalid ? "border-rose-400 bg-rose-50" : "border-slate-300"}`}
                                    disabled={working}
                                    inputMode="decimal"
                                    onInput={(event) =>
                                      updateAmount(definition, event.currentTarget.value)
                                    }
                                    placeholder="0.00"
                                    type="text"
                                    value={amount}
                                  />
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                  {!groups.length && (
                    <p class="text-sm text-slate-500">
                      No available {type} budget entries for {financialMonthLabel(month)} {year}.
                    </p>
                  )}
                </section>
              );
            })}
          </div>
        )}

        <div class="flex flex-wrap items-center justify-between gap-3">
          <p class="text-sm text-slate-600">
            {invalidAmounts.length
              ? `${invalidAmounts.length} amount${invalidAmounts.length === 1 ? "" : "s"} need correction.`
              : `${parsedRows.length} record${parsedRows.length === 1 ? "" : "s"} · ${financialMoneyFormat.format(total)} total`}
          </p>
          <Button
            disabled={working || loading || settingsLoading || !query.success}
            type="submit"
            variant="primary"
          >
            {working ? "Saving…" : `Save ${financialMonthLabel(month)}`}
          </Button>
        </div>
      </form>
    </AdminCard>
  );
}
