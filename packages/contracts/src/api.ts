import { z } from "zod";
import { nullableText } from "./common.js";

export const advancedFilterSchema = z
  .object({
    field: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_.]{0,127}$/),
    operator: z.enum(["contains", "equals"]),
    value: z.string().trim().min(1).max(200),
  })
  .strict();

export const paginationQuerySchema = z.object({
  cursor: nullableText(),
  search: nullableText(),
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

export type AdvancedFilter = z.infer<typeof advancedFilterSchema>;
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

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
