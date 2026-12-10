import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  annualIncomeLimit,
  defaultIncomeBandSettings,
  findIncomeBand,
  incomeBandSettingsSchema,
  type IncomeBand,
  type IncomeBandSettings,
} from "@thecaringplace/open-pantry-contracts";

const assistedBand: IncomeBand = {
  id: "assisted",
  label: "Assisted",
  annualIncomeLimits: [12_000, 98_000],
};
const standardBand: IncomeBand = {
  id: "standard",
  label: "Standard",
  annualIncomeLimits: [24_000, 196_000],
};
const configuredIncomeBands: IncomeBandSettings = {
  currency: "CAD",
  maxHouseholdSize: 2,
  bands: [assistedBand, standardBand],
};

void describe("configurable household income bands", () => {
  it("starts with the requested currency and household-size defaults", () => {
    assert.deepEqual(defaultIncomeBandSettings, {
      currency: "USD",
      maxHouseholdSize: 8,
      bands: [],
    });
    assert.equal(incomeBandSettingsSchema.safeParse(defaultIncomeBandSettings).success, true);
  });

  it("uses only explicitly configured household sizes", () => {
    assert.equal(
      annualIncomeLimit(2, assistedBand, configuredIncomeBands.maxHouseholdSize),
      98_000,
    );
    assert.equal(annualIncomeLimit(3, assistedBand, configuredIncomeBands.maxHouseholdSize), null);
    assert.equal(findIncomeBand(500, 3, configuredIncomeBands), null);
  });

  it("classifies annualized monthly income using configured inclusive limits", () => {
    assert.deepEqual(findIncomeBand(1_000, 1, configuredIncomeBands), {
      id: "assisted",
      label: "Assisted",
    });
    assert.deepEqual(findIncomeBand(1_000.01, 1, configuredIncomeBands), {
      id: "standard",
      label: "Standard",
    });
    assert.equal(findIncomeBand(2_000.01, 1, configuredIncomeBands), null);
  });

  it("rejects limits that are not ordered in configured band order", () => {
    assert.equal(
      incomeBandSettingsSchema.safeParse({
        ...configuredIncomeBands,
        bands: [standardBand, assistedBand],
      }).success,
      false,
    );
  });
});
