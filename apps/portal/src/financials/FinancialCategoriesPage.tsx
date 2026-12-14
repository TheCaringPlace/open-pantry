import { AdminCard } from "../components/AdminCard.js";
import { useEffect, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import {
  financialCategoriesSchema,
  type FinancialCategories,
  type FinancialBudgets,
} from "@thecaringplace/open-pantry-contracts";
import { ErrorContent, Button, Notice } from "@thecaringplace/open-pantry-ui";
import { Plus } from "lucide-preact";
import { PageHeading } from "../components/PageHeading.js";
import {
  getFinancialBudgets,
  getFinancialCategories,
  saveFinancialCategories,
  setFinancialFiscalYearStartMonth,
} from "../reports/api.js";
import { useRecentItem } from "../home/useRecentItem.js";

export default function FinancialCategoriesPage() {
  useRecentItem({ type: "page", link: "/portal/financials/settings" });
  const [configuration, setConfiguration] = useState<FinancialCategories>({ categories: [] });
  const [budgets, setBudgets] = useState<FinancialBudgets | null>(null);
  const [fiscalYearStartMonth, setFiscalYearStartMonth] = useState<number | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const settingsQuery = useQuery({
    queryKey: ["financial-settings"],
    queryFn: async () => {
      const [savedCategories, savedBudgets] = await Promise.all([
        getFinancialCategories(),
        getFinancialBudgets(),
      ]);
      return { categories: savedCategories, budgets: savedBudgets };
    },
  });
  const categoriesMutation = useMutation({ mutationFn: saveFinancialCategories });
  const fiscalMutation = useMutation({ mutationFn: setFinancialFiscalYearStartMonth });
  const loading = settingsQuery.isPending;

  useEffect(() => {
    if (settingsQuery.data && configuration.categories.length === 0 && budgets === null) {
      setConfiguration(settingsQuery.data.categories);
      setBudgets(settingsQuery.data.budgets);
      setFiscalYearStartMonth(settingsQuery.data.budgets.fiscalYearStartMonth);
    }
  }, [settingsQuery.data, configuration.categories.length, budgets]);

  function updateCategory(
    index: number,
    update: (
      category: FinancialCategories["categories"][number],
    ) => FinancialCategories["categories"][number],
  ) {
    setConfiguration((current) => ({
      categories: current.categories.map((category, itemIndex) =>
        itemIndex === index ? update(category) : category,
      ),
    }));
  }

  async function save(event: Event) {
    event.preventDefault();
    const parsed = financialCategoriesSchema.safeParse(configuration);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check category and name definitions.");
      return;
    }
    setWorking(true);
    setError(null);
    setNotice(null);
    try {
      setConfiguration(await categoriesMutation.mutateAsync(parsed.data));
      await queryClient.invalidateQueries({ queryKey: ["financial-settings"] });
      setNotice("Financial categories and names saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to save financial categories.");
    } finally {
      setWorking(false);
    }
  }

  async function saveFiscalYearStartMonth(event: Event) {
    event.preventDefault();
    if (
      !budgets ||
      fiscalYearStartMonth === null ||
      fiscalYearStartMonth === budgets.fiscalYearStartMonth
    ) {
      return;
    }
    const monthName = formatMonth(fiscalYearStartMonth);
    if (
      !window.confirm(
        `Change the fiscal year to start in ${monthName}? Existing budgets and imported records will be retained. The current budget year may change.`,
      )
    ) {
      setFiscalYearStartMonth(budgets.fiscalYearStartMonth);
      return;
    }

    setWorking(true);
    setError(null);
    setNotice(null);
    try {
      const updatedBudgets = await fiscalMutation.mutateAsync(fiscalYearStartMonth);
      await queryClient.invalidateQueries({ queryKey: ["financial-settings"] });
      setBudgets(updatedBudgets);
      setFiscalYearStartMonth(updatedBudgets.fiscalYearStartMonth);
      setNotice(
        `Fiscal year settings saved. ${updatedBudgets.currentYear} is the current budget year; prior budgets and imported records are retained.`,
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to update the fiscal year start.");
    } finally {
      setWorking(false);
    }
  }

  if (loading || (settingsQuery.data !== undefined && budgets === null)) {
    return <p class="text-sm text-slate-500">Loading financial settings…</p>;
  }
  if (settingsQuery.isError && budgets === null) {
    return (
      <Notice tone="warning" role="alert">
        <ErrorContent
          error={
            settingsQuery.error instanceof Error
              ? settingsQuery.error
              : "Unable to load financial settings."
          }
        />
      </Notice>
    );
  }

  return (
    <div class="max-w-6xl space-y-6">
      <PageHeading title="Financial categories and names" />
      <p class="max-w-3xl text-sm leading-6 text-slate-600">
        Define the income and expense categories and names used by budgets and imported records.
        Deactivate definitions instead of removing them so they remain valid for historical years.
        Only active categories and names are available in the current budget.
      </p>
      {error && (
        <Notice tone="warning" role="alert">
          <ErrorContent error={error} />
        </Notice>
      )}
      {notice && <Notice>{notice}</Notice>}

      <AdminCard class="space-y-4">
        <div>
          <h2 class="text-lg font-semibold text-slate-900">Fiscal year</h2>
          <p class="mt-1 text-sm leading-6 text-slate-600">
            Set the month when each fiscal year begins. Imported record dates remain calendar dates;
            budget years are labeled by the calendar year in which the fiscal year ends.
          </p>
        </div>
        <form
          class="flex flex-wrap items-end gap-3"
          onSubmit={(event) => void saveFiscalYearStartMonth(event)}
        >
          <label
            class="grid gap-1 text-sm font-semibold text-slate-700"
            for="fiscal-year-start-month"
          >
            Fiscal year starts in
            <select
              class="min-h-11 min-w-48 rounded-lg border border-slate-300 bg-white px-3 font-normal"
              disabled={working || fiscalYearStartMonth === null}
              id="fiscal-year-start-month"
              onChange={(event) => setFiscalYearStartMonth(Number(event.currentTarget.value))}
              value={fiscalYearStartMonth ?? 1}
            >
              {Array.from({ length: 12 }, (_, index) => {
                const month = index + 1;
                return (
                  <option key={month} value={month}>
                    {formatMonth(month)}
                  </option>
                );
              })}
            </select>
          </label>
          <Button
            disabled={
              working ||
              !budgets ||
              fiscalYearStartMonth === null ||
              fiscalYearStartMonth === budgets.fiscalYearStartMonth
            }
            type="submit"
            variant="primary"
          >
            {working ? "Saving…" : "Save fiscal year setting"}
          </Button>
        </form>
      </AdminCard>

      <form class="space-y-5" onSubmit={(event) => void save(event)}>
        {configuration.categories.map((category, categoryIndex) => (
          <details
            class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            key={`${category.type}-${categoryIndex}`}
          >
            <summary class="cursor-pointer text-base font-semibold text-slate-900 marker:text-slate-500">
              {category.category || "New category"}
              <span class="ml-2 text-sm font-normal capitalize text-slate-600">
                {category.type} · {category.active ? "Active" : "Inactive"} ·{" "}
                {category.names.length} {category.names.length === 1 ? "name" : "names"}
              </span>
            </summary>
            <div class="mt-5 space-y-4">
              <div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-end">
                <label class="grid gap-1 text-sm font-semibold text-slate-700">
                  Type
                  <select
                    class="min-h-11 rounded-lg border border-slate-300 bg-white px-3 font-normal"
                    disabled={working}
                    onChange={(event) => {
                      const type = event.currentTarget.value === "expense" ? "expense" : "income";
                      updateCategory(categoryIndex, (current) => ({ ...current, type }));
                    }}
                    value={category.type}
                  >
                    <option value="income">Income</option>
                    <option value="expense">Expense</option>
                  </select>
                </label>
                <label class="grid gap-1 text-sm font-semibold text-slate-700">
                  Category
                  <input
                    class="min-h-11 rounded-lg border border-slate-300 px-3 font-normal"
                    disabled={working}
                    maxLength={120}
                    onInput={(event) => {
                      const categoryName = event.currentTarget.value;
                      updateCategory(categoryIndex, (current) => ({
                        ...current,
                        category: categoryName,
                      }));
                    }}
                    required
                    value={category.category}
                  />
                </label>
                <label class="flex min-h-11 items-center gap-2 text-sm font-medium text-slate-700">
                  <input
                    checked={category.active}
                    disabled={working}
                    onChange={(event) =>
                      updateCategory(categoryIndex, (current) => ({
                        ...current,
                        active: event.currentTarget.checked,
                      }))
                    }
                    type="checkbox"
                  />
                  Active
                </label>
              </div>

              <div class="space-y-3 border-t border-slate-200 pt-4">
                <h2 class="text-base font-semibold text-slate-900">Names</h2>
                {category.names.map((name, nameIndex) => (
                  <div
                    class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
                    key={nameIndex}
                  >
                    <label class="grid gap-1 text-sm font-semibold text-slate-700">
                      Name
                      <input
                        class="min-h-11 rounded-lg border border-slate-300 px-3 font-normal"
                        disabled={working}
                        maxLength={200}
                        onInput={(event) => {
                          const nameText = event.currentTarget.value;
                          updateCategory(categoryIndex, (current) => ({
                            ...current,
                            names: current.names.map((entry, entryIndex) =>
                              entryIndex === nameIndex ? { ...entry, name: nameText } : entry,
                            ),
                          }));
                        }}
                        required
                        value={name.name}
                      />
                    </label>
                    <label class="flex min-h-11 items-center gap-2 text-sm font-medium text-slate-700">
                      <input
                        checked={name.active}
                        disabled={working}
                        onChange={(event) => {
                          const active = event.currentTarget.checked;
                          updateCategory(categoryIndex, (current) => ({
                            ...current,
                            names: current.names.map((entry, entryIndex) =>
                              entryIndex === nameIndex ? { ...entry, active } : entry,
                            ),
                          }));
                        }}
                        type="checkbox"
                      />
                      Active
                    </label>
                  </div>
                ))}
                <Button
                  disabled={working || category.names.length >= 500}
                  onClick={() =>
                    updateCategory(categoryIndex, (current) => ({
                      ...current,
                      names: [...current.names, { name: "", active: true }],
                    }))
                  }
                  type="button"
                  variant="secondary"
                >
                  <Plus aria-hidden="true" size={16} /> Add name
                </Button>
              </div>
            </div>
          </details>
        ))}

        <div class="flex flex-wrap gap-2">
          <Button
            disabled={working || configuration.categories.length >= 300}
            onClick={() =>
              setConfiguration((current) => ({
                categories: [
                  ...current.categories,
                  { type: "income", category: "", active: true, names: [] },
                ],
              }))
            }
            type="button"
            variant="secondary"
          >
            <Plus aria-hidden="true" size={16} /> Add category
          </Button>
          <Button disabled={working} type="submit" variant="primary">
            {working ? "Saving…" : "Save categories and names"}
          </Button>
        </div>
      </form>
    </div>
  );
}

function formatMonth(month: number): string {
  return new Date(Date.UTC(2024, month - 1, 1)).toLocaleString("en-US", {
    month: "long",
    timeZone: "UTC",
  });
}
