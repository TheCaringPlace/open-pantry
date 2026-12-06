import { z } from "zod";
import { text, type ExactOptionalProperties } from "./common.js";

export const financialTypeSchema = z.enum(["income", "expense"]);

export const financialAmountSchema = z
  .number()
  .finite()
  .min(0)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, {
    message: "Financial amounts must have no more than two decimal places.",
  });

export const financialBudgetItemSchema = z
  .object({
    type: financialTypeSchema,
    category: text().max(120),
    name: text().max(200),
    value: financialAmountSchema,
  })
  .strict();

export const financialBudgetSchema = z
  .object({
    year: z.number().int().min(1900).max(9999),
    items: z.array(financialBudgetItemSchema).max(500),
  })
  .strict()
  .superRefine(({ items }, context) => {
    const keys = new Set<string>();
    for (const [index, item] of items.entries()) {
      const key = `${item.type}\u0000${item.category}\u0000${item.name}`;
      if (keys.has(key)) {
        context.addIssue({
          code: "custom",
          path: ["items", index],
          message: "Budget entries must have unique type, category, and name combinations.",
        });
      }
      keys.add(key);
    }
  });

export const financialCategoryNameSchema = z
  .object({ name: text().max(200), active: z.boolean() })
  .strict();

export const financialCategorySchema = z
  .object({
    type: financialTypeSchema,
    category: text().max(120),
    active: z.boolean(),
    names: z.array(financialCategoryNameSchema).max(500),
  })
  .strict()
  .superRefine(({ names }, context) => {
    const seenNames = new Set<string>();
    for (const [index, item] of names.entries()) {
      if (seenNames.has(item.name)) {
        context.addIssue({
          code: "custom",
          path: ["names", index, "name"],
          message: "Names must be unique within a category.",
        });
      }
      seenNames.add(item.name);
    }
  });

export const financialCategoriesSchema = z
  .object({ categories: z.array(financialCategorySchema).max(300) })
  .strict()
  .superRefine(({ categories }, context) => {
    const seenCategories = new Set<string>();
    for (const [index, item] of categories.entries()) {
      const key = `${item.type}\u0000${item.category}`;
      if (seenCategories.has(key)) {
        context.addIssue({
          code: "custom",
          path: ["categories", index, "category"],
          message: "Category names must be unique within each type.",
        });
      }
      seenCategories.add(key);
    }
  });

export const financialBudgetsSchema = z
  .object({
    currentYear: z.number().int().min(1900).max(9999),
    fiscalYearStartMonth: z.number().int().min(1).max(12),
    budgets: z.array(financialBudgetSchema).min(1).max(100),
  })
  .strict()
  .superRefine(({ currentYear, budgets }, context) => {
    const years = new Set<number>();
    for (const [index, budget] of budgets.entries()) {
      if (years.has(budget.year)) {
        context.addIssue({
          code: "custom",
          path: ["budgets", index, "year"],
          message: "There can only be one budget for each year.",
        });
      }
      years.add(budget.year);
    }
    if (!years.has(currentYear)) {
      context.addIssue({
        code: "custom",
        path: ["currentYear"],
        message: "The current budget year must have a saved budget.",
      });
    }
  });

export const financialBudgetsCurrentYearSchema = z
  .object({ year: z.number().int().min(1900).max(9999) })
  .strict();

export const financialFiscalYearStartMonthSchema = z
  .object({ startMonth: z.number().int().min(1).max(12) })
  .strict();

export const financialBudgetYearParamsSchema = z
  .object({ year: z.coerce.number().int().min(1900).max(9999) })
  .strict();

export const financialSummaryQuerySchema = z
  .object({
    year: z.coerce.number().int().min(1900).max(9999),
    type: financialTypeSchema,
  })
  .strict();

export const financialSummaryRowSchema = z
  .object({
    year: z.number().int().min(1900).max(9999),
    month: z.string().regex(/^(00|0[1-9]|1[0-2])$/),
    type: financialTypeSchema,
    category: text().max(120),
    name: text().max(200),
    value: financialAmountSchema,
  })
  .strict();

export const financialSummaryRowsSchema = z.array(financialSummaryRowSchema).min(1).max(10_000);
export const financialSummaryImportRequestSchema = z
  .object({ rows: financialSummaryRowsSchema })
  .strict();

export const financialSummariesResponseSchema = z.object({
  summaries: z.array(financialSummaryRowSchema),
});

export const financialSummaryImportResponseSchema = z.object({
  imported: z.number().int().min(0),
});

export const financialOverviewSchema = z
  .object({
    currentYear: z.number().int().min(1900).max(9999),
    fiscalYearStartMonth: z.number().int().min(1).max(12),
    periodStart: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    periodEnd: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    asOf: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    items: z
      .array(
        z
          .object({
            type: financialTypeSchema,
            category: text().max(120),
            name: text().max(200),
            budget: financialAmountSchema,
            actual: financialAmountSchema,
          })
          .strict(),
      )
      .max(10_000),
  })
  .strict();

export function financialBudgetYearForDate(
  calendarYear: number,
  calendarMonth: number,
  fiscalYearStartMonth: number,
): number {
  return fiscalYearStartMonth === 1 || calendarMonth < fiscalYearStartMonth
    ? calendarYear
    : calendarYear + 1;
}

export type FinancialCategories = z.infer<typeof financialCategoriesSchema>;
export type FinancialCategory = z.infer<typeof financialCategorySchema>;
export type FinancialType = z.infer<typeof financialTypeSchema>;
export type FinancialBudget = z.infer<typeof financialBudgetSchema>;
export type FinancialBudgets = z.infer<typeof financialBudgetsSchema>;
export type FinancialOverview = z.infer<typeof financialOverviewSchema>;
export type FinancialBudgetItem = z.infer<typeof financialBudgetItemSchema>;
export type FinancialSummaryRow = z.infer<typeof financialSummaryRowSchema>;
export type FinancialBudgetInput = ExactOptionalProperties<z.input<typeof financialBudgetSchema>>;
export type FinancialBudgetsCurrentYearInput = ExactOptionalProperties<
  z.input<typeof financialBudgetsCurrentYearSchema>
>;
export type FinancialFiscalYearStartMonthInput = ExactOptionalProperties<
  z.input<typeof financialFiscalYearStartMonthSchema>
>;
export type FinancialCategoriesInput = ExactOptionalProperties<
  z.input<typeof financialCategoriesSchema>
>;
export type FinancialSummaryImportInput = ExactOptionalProperties<
  z.input<typeof financialSummaryImportRequestSchema>
>;
export type FinancialSummaryQuery = z.output<typeof financialSummaryQuerySchema>;
