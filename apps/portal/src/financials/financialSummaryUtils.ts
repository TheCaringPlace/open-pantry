import {
  type FinancialCategories,
  type FinancialBudgets,
  type FinancialSummaryRow,
} from "@thecaringplace/open-pantry-contracts";
import { createCurrencyFormatter } from "../shared/currency.js";

export const financialTypes = ["income", "expense"] as const;
export type FinancialType = (typeof financialTypes)[number];
export type FinancialDefinition = Pick<FinancialSummaryRow, "type" | "category" | "name">;

export const financialMonthNames = Array.from({ length: 12 }, (_, index) =>
  new Date(Date.UTC(2024, index, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" }),
);

export const financialMoneyFormat = createCurrencyFormatter("USD", "en-US");

export function financialMonthLabel(month: string): string {
  if (month === "00") {
    return "All year";
  }
  return financialMonthNames[Number(month) - 1] ?? month;
}

export function financialMonthValue(index: number): string {
  return String(index + 1).padStart(2, "0");
}

function financialBudgetYear(year: number, month: string, startMonth: number): number {
  if (month === "00") {
    return year;
  }
  return Number(month) < startMonth ? year + 1 : year;
}

export function financialAmountKey(
  year: number,
  month: string,
  definition: FinancialDefinition,
): string {
  return `${year}\u0000${month}\u0000${definition.type}\u0000${definition.category}\u0000${definition.name}`;
}

export function getFinancialDefinitions(
  year: number,
  month: string,
  categories: FinancialCategories | null,
  budgets: FinancialBudgets | null,
): FinancialDefinition[] {
  if (!categories || !budgets || !/^(00|0[1-9]|1[0-2])$/.test(month)) {
    return [];
  }
  const targetBudgetYear = financialBudgetYear(year, month, budgets.fiscalYearStartMonth);
  const budgetItems = budgets.budgets.find((entry) => entry.year === targetBudgetYear)?.items ?? [];
  const isCurrentYear = targetBudgetYear === budgets.currentYear;
  return categories.categories.flatMap((category) =>
    category.names
      .filter(
        (name) =>
          budgetItems.some(
            (item) =>
              item.type === category.type &&
              item.category === category.category &&
              item.name === name.name,
          ) &&
          (!isCurrentYear || (category.active && name.active)),
      )
      .map((name) => ({ type: category.type, category: category.category, name: name.name })),
  );
}

export function normalizeFinancialRow(
  row: FinancialSummaryRow,
  categories: FinancialCategories,
  currentBudgetYear: number,
): { data: FinancialSummaryRow | null; error: string | null } {
  const matchingCategories = categories.categories.filter(
    (category) => category.type === row.type && sameIgnoringCase(category.category, row.category),
  );
  if (!matchingCategories.length) {
    return {
      data: null,
      error: `No ${row.type} category/name definition matches “${row.category}” and “${row.name}”.`,
    };
  }
  if (matchingCategories.length > 1) {
    return {
      data: null,
      error: `More than one ${row.type} category matches “${row.category}” without regard to case.`,
    };
  }
  const definition = matchingCategories[0];
  if (!definition) {
    return { data: null, error: `No category matches “${row.category}”.` };
  }
  const matchingNames = definition.names.filter((item) => sameIgnoringCase(item.name, row.name));
  if (!matchingNames.length) {
    return {
      data: null,
      error: `No ${row.type} category/name definition matches “${row.category}” and “${row.name}”.`,
    };
  }
  if (matchingNames.length > 1) {
    return {
      data: null,
      error: `More than one name in “${definition.category}” matches “${row.name}” without regard to case.`,
    };
  }
  const name = matchingNames[0];
  if (!name) {
    return { data: null, error: `No name matches “${row.name}” in “${definition.category}”.` };
  }
  const canonicalRow = { ...row, category: definition.category, name: name.name };
  if (row.year === currentBudgetYear && (!definition.active || !name.active)) {
    return {
      data: null,
      error: `The ${row.type} category/name “${definition.category}” and “${name.name}” is inactive in the current budget year.`,
    };
  }
  return { data: canonicalRow, error: null };
}

export function groupFinancialDefinitions(definitions: FinancialDefinition[], type: FinancialType) {
  const grouped = new Map<string, FinancialDefinition[]>();
  for (const definition of definitions) {
    if (definition.type !== type) {
      continue;
    }
    const items = grouped.get(definition.category) ?? [];
    items.push(definition);
    grouped.set(definition.category, items);
  }
  return [...grouped].map(([category, items]) => ({ category, items }));
}

function sameIgnoringCase(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}
