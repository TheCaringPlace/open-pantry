import { describe, expect, it } from "vitest";
import { currencies } from "fresh-currency-codes";
import {
  defaultIncomeBandSettings,
  incomeBandSettingsSchema,
  supportedCurrencies,
  supportedCurrencyCodes,
} from "../src/income-bands.js";

describe("income band currencies", () => {
  it("uses the active currency data from fresh-currency-codes", () => {
    const activeCurrencies = currencies();
    const recordsByCode = new Map(activeCurrencies.map((record) => [record.code, record]));

    expect(
      supportedCurrencies.every(({ code, currency }) =>
        activeCurrencies.some((record) => record.code === code && record.currency === currency),
      ),
    ).toBe(true);
    expect(supportedCurrencyCodes.every((code) => recordsByCode.get(code)?.digits !== null)).toBe(
      true,
    );
    expect(supportedCurrencyCodes).toEqual(supportedCurrencies.map(({ code }) => code));
    expect(supportedCurrencyCodes).toContain("USD");
    expect(supportedCurrencyCodes).toContain("XCD");
    expect(supportedCurrencyCodes).toContain("JPY");
    expect(supportedCurrencyCodes).not.toContain("XAU");
    expect(supportedCurrencyCodes).not.toContain("XAG");
    expect(supportedCurrencyCodes).not.toContain("BOV");
  });

  it("defaults currency and household size while allowing them to be changed", () => {
    expect(defaultIncomeBandSettings).toEqual({ currency: "USD", maxHouseholdSize: 8, bands: [] });
    expect(incomeBandSettingsSchema.parse({ bands: [] })).toEqual(defaultIncomeBandSettings);
    expect(
      incomeBandSettingsSchema.safeParse({
        ...defaultIncomeBandSettings,
        currency: "CAD",
        maxHouseholdSize: 1,
        bands: [
          {
            id: "support",
            label: "Support",
            annualIncomeLimits: [10],
          },
        ],
      }).success,
    ).toBe(true);
    expect(
      incomeBandSettingsSchema.safeParse({ ...defaultIncomeBandSettings, currency: "ZZZ" }).success,
    ).toBe(false);
  });
});
