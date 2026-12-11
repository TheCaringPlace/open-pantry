import { z } from "zod";
import { nullableText } from "./common.js";

export const advancedFilterValueTypeSchema = z.enum(["number", "date", "datetime"]);
export const advancedFilterOperatorSchema = z.enum([
  "contains",
  "equals",
  "notEquals",
  "greaterThan",
  "greaterThanOrEqual",
  "lessThan",
  "lessThanOrEqual",
]);

const comparisonOperators = new Set([
  "notEquals",
  "greaterThan",
  "greaterThanOrEqual",
  "lessThan",
  "lessThanOrEqual",
]);
const numericFilterValueSchema = z.coerce.number();

export const advancedFilterSchema = z
  .object({
    field: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_.]{0,127}$/),
    operator: advancedFilterOperatorSchema,
    value: z.string().trim().min(1).max(200),
    valueType: advancedFilterValueTypeSchema.optional(),
  })
  .superRefine((filter, context) => {
    const isComparison = comparisonOperators.has(filter.operator);
    if (isComparison && !filter.valueType) {
      context.addIssue({
        code: "custom",
        path: ["valueType"],
        message: "Comparison filters require a value type.",
      });
      return;
    }
    if (!isComparison && filter.valueType) {
      context.addIssue({
        code: "custom",
        path: ["valueType"],
        message: "Value type is only valid for comparison filters.",
      });
      return;
    }
    if (
      filter.valueType === "number" &&
      !numericFilterValueSchema.safeParse(filter.value).success
    ) {
      context.addIssue({
        code: "custom",
        path: ["value"],
        message: "Enter a valid number.",
      });
    } else if (filter.valueType === "date" && !z.iso.date().safeParse(filter.value).success) {
      context.addIssue({
        code: "custom",
        path: ["value"],
        message: "Enter a valid date.",
      });
    } else if (
      filter.valueType === "datetime" &&
      !z.iso.datetime({ offset: true }).safeParse(filter.value).success
    ) {
      context.addIssue({
        code: "custom",
        path: ["value"],
        message: "Enter a valid date and time.",
      });
    }
  })
  .strict();

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

export const paginationQuerySchema = z.object({
  cursor: nullableText(),
  search: nullableText(),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
  sortBy: z
    .string()
    .regex(/^[a-zA-Z][a-zA-Z0-9_.]{0,127}$/)
    .optional(),
  sortDirection: z.enum(["asc", "desc"]).optional(),
  sortType: z.enum(["text", "number"]).optional(),
  filters: z
    .preprocess((value) => {
      if (typeof value !== "string") {
        return value;
      }
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    }, z.array(advancedFilterSchema).max(10))
    .optional(),
});

export const paginationCursorSchema = z
  .object({
    sortValue: z.string().nullable(),
    id: z.string().min(1),
    sortBy: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_.]{0,127}$/),
    sortDirection: z.enum(["asc", "desc"]),
    sortType: z.enum(["text", "number"]),
  })
  .strict();

export type AdvancedFilter = z.infer<typeof advancedFilterSchema>;
export type AdvancedFilterValueType = z.infer<typeof advancedFilterValueTypeSchema>;
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
export type PaginationCursor = z.infer<typeof paginationCursorSchema>;

export function paginate<O, I>(type: z.ZodType<O, I>) {
  return z.object({
    items: z.array(type),
    cursor: z.string().optional(),
  });
}

export const problemDetailsSchema = z
  .object({
    type: z.url().default("about:blank"),
    title: z.string(),
    status: z.number().int().min(400).max(599),
    detail: z.string().optional(),
    instance: z.string().optional(),
    errors: z
      .array(
        z.object({
          field: z.string(),
          message: z.string(),
        }),
      )
      .optional(),
  })
  .strict();

export const healthSchema = z
  .object({
    status: z.enum(["ok", "degraded"]),
    checks: z.record(z.string(), z.enum(["ok", "failed"])),
  })
  .strict();
