import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  householdDetailsSchema,
  householdListResponseSchema,
} from "@thecaringplace/open-pantry-contracts";
import { safeEncode } from "zod/v4/core";

void describe("household response contract", () => {
  it("encodes PostgreSQL numeric strings as numbers without coercing request input", () => {
    const household = {
      displayName: "Sample household",
      homeless: false,
      address1: null,
      address2: null,
      city: null,
      region: null,
      postalCode: null,
      totalIndividuals: "1001",
      county: null,
      phone: null,
      income: [],
      expense: [],
      customFields: {},
      incomeTotal: "100.50",
      expenseTotal: "20.00",
      incomeBand: null,
      id: "household-1",
      createdBy: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedBy: null,
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const encoded = safeEncode(householdListResponseSchema, { items: [household] });
    assert.equal(encoded.success, true);
    if (!encoded.success) {
      return;
    }

    assert.equal(encoded.data.items[0]?.totalIndividuals, 1001);
    assert.equal(typeof encoded.data.items[0]?.incomeTotal, "number");
    assert.equal(typeof encoded.data.items[0]?.expenseTotal, "number");
    assert.equal(
      householdDetailsSchema.safeParse({ displayName: "Sample household", totalIndividuals: "1" })
        .success,
      false,
    );
    assert.equal(
      householdDetailsSchema.safeParse({ displayName: "Sample household", totalIndividuals: 1001 })
        .success,
      true,
    );
  });
});
