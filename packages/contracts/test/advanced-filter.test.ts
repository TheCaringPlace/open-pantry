import { describe, expect, it } from "vitest";
import { advancedFilterSchema } from "../src/api.js";

describe("advancedFilterSchema comparisons", () => {
  it.each([
    ["notEquals", "number", "10.5"],
    ["greaterThan", "number", "10.5"],
    ["greaterThanOrEqual", "date", "2025-03-04"],
    ["lessThan", "datetime", "2025-03-04T10:30:00.000Z"],
    ["lessThanOrEqual", "number", "-2"],
  ] as const)("accepts %s comparisons for %s values", (operator, valueType, value) => {
    expect(
      advancedFilterSchema.safeParse({
        field: "amount",
        operator,
        value,
        valueType,
      }).success,
    ).toBe(true);
  });

  it.each([
    { field: "amount", operator: "greaterThan", value: "10" },
    { field: "amount", operator: "greaterThan", value: "NaN", valueType: "number" },
    { field: "amount", operator: "greaterThan", value: "Infinity", valueType: "number" },
    { field: "birthday", operator: "lessThan", value: "2025-02-30", valueType: "date" },
    {
      field: "createdAt",
      operator: "lessThanOrEqual",
      value: "2025-03-04T10:30",
      valueType: "datetime",
    },
  ])("rejects invalid comparison filters: $operator $value", (filter) => {
    expect(advancedFilterSchema.safeParse(filter).success).toBe(false);
  });
});
