import { useEffect, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import {
  financialBudgetSchema,
  type FinancialBudget,
  type FinancialCategories,
  type FinancialBudgets,
  type FinancialBudgetItem,
} from "@thecaringplace/open-pantry-contracts";
import { ErrorContent, Button, Notice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { DangerZone } from "../components/DangerZone.js";
import { PageHeading } from "../components/PageHeading.js";
import {
  getFinancialBudgets,
  getFinancialCategories,
  deleteFinancialBudget,
  saveFinancialBudget,
  setCurrentFinancialBudget,
} from "../reports/api.js";
import { Plus } from "lucide-preact";
import { useRecentItem } from "../home/useRecentItem.js";
import { groupFinancialDefinitions, type FinancialDefinition } from "./financialSummaryUtils.js";

const currentYear = new Date().getFullYear();
const moneyFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export default function FinancialBudgetsPage() {
  useRecentItem({ type: "page", link: "/portal/financials/budget" });
  const [budgets, setBudgets] = useState<FinancialBudgets | null>(null);
  const [categories, setCategories] = useState<FinancialCategories | null>(null);
  const [budget, setBudget] = useState<FinancialBudget | null>(null);
  const [newBudgetYear, setNewBudgetYear] = useState(String(currentYear));
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const settingsQuery = useQuery({
    queryKey: ["financial-settings"],
    queryFn: async () => {
      const [savedBudgets, savedCategories] = await Promise.all([
        getFinancialBudgets(),
        getFinancialCategories(),
      ]);
      return { budgets: savedBudgets, categories: savedCategories };
    },
  });
  const saveMutation = useMutation({ mutationFn: saveFinancialBudget });
  const currentMutation = useMutation({ mutationFn: setCurrentFinancialBudget });
  const deleteMutation = useMutation({ mutationFn: deleteFinancialBudget });
  const loading = settingsQuery.isPending;

  useEffect(() => {
    const savedBudgets = settingsQuery.data?.budgets;
    if (budgets === null && savedBudgets) {
      const savedCategories = settingsQuery.data?.categories;
      if (savedCategories) {
        setBudgets(savedBudgets);
        setCategories(savedCategories);
        setBudget(
          savedBudgets.budgets.find(({ year }) => year === savedBudgets.currentYear) ?? {
            year: savedBudgets.currentYear,
            items: [],
          },
        );
        setNewBudgetYear(String(savedBudgets.currentYear));
      }
    }
  }, [budgets, settingsQuery.data]);

  const definitions = getDefinitions(categories, budget, budgets);
  const savedBudget = budgets?.budgets.find(({ year }) => year === budget?.year);
  const isSavedBudget = savedBudget !== undefined;
  const dirty =
    budget !== null &&
    JSON.stringify(budget) !== JSON.stringify(savedBudget ?? { year: budget.year, items: [] });

  function selectBudgetYear(year: number) {
    if (budget?.year === year) {
      return;
    }
    if (dirty && !window.confirm(`Discard unsaved changes to the ${budget.year} budget?`)) {
      return;
    }
    const saved = budgets?.budgets.find((entry) => entry.year === year);
    setBudget(saved ?? { year, items: [] });
    setError(null);
    setNotice(null);
  }

  function openNewBudgetYear() {
    const year = Number(newBudgetYear);
    if (Number.isInteger(year) && year >= 1900 && year <= 9999) {
      selectBudgetYear(year);
    }
  }

  function updateValue(definition: FinancialDefinition, value: number) {
    setBudget((current) => {
      if (!current) {
        return current;
      }
      const key = itemKey(definition);
      const exists = current.items.some((item) => itemKey(item) === key);
      const items = exists
        ? current.items.map((item) => (itemKey(item) === key ? { ...item, value } : item))
        : [...current.items, { ...definition, value }];
      return { ...current, items };
    });
  }

  async function save(event: Event) {
    event.preventDefault();
    if (!budget || !budgets) {
      return;
    }
    setWorking(true);
    setError(null);
    setNotice(null);
    const visibleKeys = new Set(definitions.map(itemKey));
    const byKey = new Map(budget.items.map((item) => [itemKey(item), item]));
    const items: FinancialBudgetItem[] = [
      ...definitions.map((definition) => ({
        ...definition,
        value: byKey.get(itemKey(definition))?.value ?? 0,
      })),
      ...budget.items.filter((item) => !visibleKeys.has(itemKey(item))),
    ];
    const parsed = financialBudgetSchema.safeParse({ ...budget, items });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the budget values.");
      setWorking(false);
      return;
    }
    try {
      const saved = await saveMutation.mutateAsync(parsed.data);
      setBudgets(saved);
      await queryClient.invalidateQueries({ queryKey: ["financial-settings"] });
      setBudget(parsed.data);
      setNotice(`The ${parsed.data.year} budget was saved.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to save the budget.");
    } finally {
      setWorking(false);
    }
  }

  async function markAsCurrent() {
    if (!budget || dirty) {
      return;
    }
    setWorking(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await currentMutation.mutateAsync(budget.year);
      setBudgets(updated);
      await queryClient.invalidateQueries({ queryKey: ["financial-settings"] });
      setNotice(`${budget.year} is now the current budget.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to change the current budget.");
    } finally {
      setWorking(false);
    }
  }

  async function deleteSelectedBudget() {
    if (!budget || !budgets || !isSavedBudget || budget.year === budgets.currentYear) {
      return;
    }
    if (budgets.budgets.length <= 1) {
      return;
    }
    const confirmed = window.confirm(
      `Delete the ${budget.year} budget? Imported income and expense records for ${budget.year} will be kept.`,
    );
    if (!confirmed) {
      return;
    }
    setWorking(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await deleteMutation.mutateAsync(budget.year);
      setBudgets(updated);
      await queryClient.invalidateQueries({ queryKey: ["financial-settings"] });
      setBudget(updated.budgets.find(({ year }) => year === updated.currentYear) ?? null);
      setNotice(`The ${budget.year} budget was deleted. Imported records were kept.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to delete the budget.");
    } finally {
      setWorking(false);
    }
  }

  if (loading || (settingsQuery.data !== undefined && budgets === null)) {
    return <p class="text-sm text-slate-500">Loading financial budgets…</p>;
  }

  if (!budget || !budgets || !categories) {
    return (
      <Notice tone="warning">
        <ErrorContent
          error={
            settingsQuery.error instanceof Error
              ? settingsQuery.error
              : "Financial budget configuration is unavailable."
          }
        />
      </Notice>
    );
  }

  return (
    <div class="max-w-6xl space-y-6">
      <PageHeading title="Annual budgets" />
      {error && (
        <Notice tone="warning" role="alert">
          <ErrorContent error={error} />
        </Notice>
      )}
      {notice && <Notice>{notice}</Notice>}

      <AdminCard class="max-w-6xl space-y-5">
        <div>
          <h2 class="text-xl font-semibold text-slate-900">Budget Year</h2>
        </div>
        <div class="flex flex-wrap items-end justify-between gap-4">
          <label class="grid max-w-xs gap-1 text-sm font-semibold text-slate-700" for="budget-year">
            Budget year
            <select
              class="min-h-11 rounded-lg border border-slate-300 bg-white px-3 font-normal"
              disabled={working}
              id="budget-year"
              onChange={(event) => selectBudgetYear(Number(event.currentTarget.value))}
              value={budget.year}
            >
              {Array.from(new Set([...budgets.budgets.map(({ year }) => year), budget.year]))
                .toSorted((left, right) => right - left)
                .map((year) => (
                  <option key={year} value={year}>
                    {year}
                    {year === budgets.currentYear ? " (Current)" : ""}
                  </option>
                ))}
            </select>
          </label>
          {budget.year === budgets.currentYear ? (
            <span class="rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100">
              Current budget
            </span>
          ) : (
            <Button
              disabled={working || dirty || !isSavedBudget}
              onClick={() => void markAsCurrent()}
              type="button"
              variant="secondary"
            >
              Mark {budget.year} as current
            </Button>
          )}
        </div>
        <div class="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-4">
          <label class="grid gap-1 text-sm font-semibold text-slate-700" for="new-budget-year">
            New budget year
            <input
              class="min-h-11 w-36 rounded-lg border border-slate-300 px-3 font-normal"
              disabled={working}
              id="new-budget-year"
              max="9999"
              min="1900"
              onInput={(event) => setNewBudgetYear(event.currentTarget.value)}
              required
              step="1"
              type="number"
              value={newBudgetYear}
            />
          </label>
          <Button
            disabled={
              working ||
              !Number.isInteger(Number(newBudgetYear)) ||
              Number(newBudgetYear) < 1900 ||
              Number(newBudgetYear) > 9999
            }
            onClick={openNewBudgetYear}
            type="button"
            variant="secondary"
          >
            <Plus size={16} /> Budget
          </Button>
        </div>
      </AdminCard>

      <AdminCard class="space-y-5">
        <form class="space-y-4" onSubmit={(event) => void save(event)}>
          <div class="grid gap-5 md:grid-cols-2">
            {(["income", "expense"] as const).map((type) => {
              const categoriesForType = groupFinancialDefinitions(definitions, type);
              const title = type === "income" ? "Income" : "Expenses";
              const typeTotal = categoriesForType.reduce(
                (total, group) =>
                  total +
                  group.items.reduce(
                    (subtotal, item) => subtotal + getBudgetValue(budget, item),
                    0,
                  ),
                0,
              );
              return (
                <section
                  aria-labelledby={`budget-${type}-heading`}
                  class="space-y-4 rounded-xl border border-slate-200 bg-white p-4"
                  key={type}
                >
                  <div class="flex items-baseline justify-between gap-3 border-b border-slate-200 pb-3">
                    <h2 class="text-xl font-semibold text-slate-900" id={`budget-${type}-heading`}>
                      {title}
                    </h2>
                    <p class="text-sm font-semibold tabular-nums text-slate-700">
                      Total {moneyFormat.format(typeTotal)}
                    </p>
                  </div>
                  {categoriesForType.map((group) => {
                    const categoryTotal = group.items.reduce(
                      (total, item) => total + getBudgetValue(budget, item),
                      0,
                    );
                    return (
                      <section class="space-y-2" key={`${type}-${group.category}`}>
                        <div class="flex items-baseline justify-between gap-3">
                          <h3 class="font-semibold text-slate-800">{group.category}</h3>
                          <span class="text-sm tabular-nums text-slate-600">
                            {moneyFormat.format(categoryTotal)}
                          </span>
                        </div>
                        <div class="divide-y divide-slate-100 rounded-lg border border-slate-200">
                          {group.items.map((definition) => (
                            <label
                              class="flex items-center justify-between gap-3 px-3 py-2 text-sm text-slate-700"
                              key={itemKey(definition)}
                            >
                              <span>{definition.name}</span>
                              <input
                                aria-label={`${group.category} ${definition.name} annual value`}
                                class="min-h-10 w-36 rounded-md border border-slate-300 px-2 text-right tabular-nums"
                                disabled={working}
                                inputMode="decimal"
                                min="0"
                                onInput={(event) =>
                                  updateValue(definition, Number(event.currentTarget.value))
                                }
                                step="0.01"
                                type="number"
                                value={getBudgetValue(budget, definition)}
                              />
                            </label>
                          ))}
                        </div>
                      </section>
                    );
                  })}
                  {!categoriesForType.length && (
                    <p class="text-sm text-slate-500">
                      No available {type} definitions for this year.
                    </p>
                  )}
                </section>
              );
            })}
          </div>
          {!definitions.length && (
            <p class="text-sm text-slate-500">
              Configure categories and names before adding values to this budget.
            </p>
          )}
          <Button disabled={working} type="submit" variant="primary">
            {working ? "Saving…" : `Save ${budget.year} budget`}
          </Button>
        </form>
      </AdminCard>
      <DangerZone
        buttonLabel={`Delete ${budget.year} budget`}
        className="max-w-6xl"
        description={(() => {
          if (!isSavedBudget) {
            return "Save this budget before deleting it.";
          }
          if (budget.year === budgets.currentYear) {
            return "Mark another saved budget as current before deleting this one.";
          }
          if (budgets.budgets.length <= 1) {
            return "At least one budget year must remain.";
          }
          return "Deleting this budget does not delete its imported income or expense records.";
        })()}
        disabled={
          working ||
          !isSavedBudget ||
          budget.year === budgets.currentYear ||
          budgets.budgets.length <= 1
        }
        onDelete={() => void deleteSelectedBudget()}
      />
    </div>
  );
}

function getDefinitions(
  categories: FinancialCategories | null,
  budget: FinancialBudget | null,
  budgets: FinancialBudgets | null,
): FinancialDefinition[] {
  if (!categories || !budget || !budgets) {
    return [];
  }
  const isCurrent = budget.year === budgets.currentYear;
  return categories.categories.flatMap((category) =>
    category.names
      .filter((name) => !isCurrent || (category.active && name.active))
      .map((name) => ({ type: category.type, category: category.category, name: name.name })),
  );
}

function itemKey(item: { type: string; category: string; name: string }): string {
  return `${item.type}\u0000${item.category}\u0000${item.name}`;
}

function getBudgetValue(budget: FinancialBudget, definition: FinancialDefinition): number {
  return budget.items.find((item) => itemKey(item) === itemKey(definition))?.value ?? 0;
}
