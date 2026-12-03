import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  serviceCategoryListResponseSchema,
  serviceCategorySchema,
} from "@thecaringplace/open-pantry-contracts";
import { safeEncode } from "zod/v4/core";

void describe("service category response contract", () => {
  it("parses PostgreSQL numeric strings before response serialization", () => {
    const now = "2026-01-01T00:00:00.000Z";
    const category = serviceCategorySchema.parse({
      id: "category-1",
      name: "Food",
      times: "3",
      per: "2",
      periodUnit: "week",
      recordBy: "household",
      requirements: {},
      customFields: {},
      createdBy: null,
      createdAt: now,
      updatedBy: null,
      updatedAt: now,
    });

    const result = safeEncode(serviceCategoryListResponseSchema, { items: [category] });
    assert.equal(result.success, true);
    if (!result.success) {
      return;
    }

    assert.equal(result.data.items[0]?.times, 3);
    assert.equal(result.data.items[0]?.per, 2);
  });
});
