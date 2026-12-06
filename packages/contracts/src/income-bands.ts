import { z } from "zod";
import { currencies } from "fresh-currency-codes";
import type { ExactOptionalProperties } from "./common.js";

const annualAmountSchema = z.number().finite().int().positive().max(59_999_999_999);
const percentageSchema = z
  .number()
  .finite()
  .min(0)
  .max(10_000)
  .refine((value) => Math.round(value * 100) / 100 === value, "Use no more than two decimals.");

// Some funds and accounting units have digits despite not being general-purpose currencies.
const nonCirculatingIsoCurrencyCodesWithDigits = new Set([
  "BOV",
  "CHE",
  "CHW",
  "CLF",
  "COU",
  "MXV",
  "USN",
  "XAD",
]);

export const supportedCurrencies = currencies()
  .filter(
    ({ code, digits }) => digits !== null && !nonCirculatingIsoCurrencyCodesWithDigits.has(code),
  )
  .map(({ code, currency }) => ({ code, currency }));
export const supportedCurrencyCodes = toNonEmptyTuple(supportedCurrencies.map(({ code }) => code));

const supportedCurrencyCodeSchema = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .refine((code) => supportedCurrencyCodes.includes(code), "Choose a supported currency.");

function toNonEmptyTuple<T>(values: T[]): [T, ...T[]] {
  const [first, ...rest] = values;
  if (first === undefined) {
    throw new Error("At least one supported currency is required.");
  }
  return [first, ...rest];
}

export const incomeBandSchema = z
  .object({
    id: z
      .string()
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/)
      .max(80),
    label: z.string().trim().min(1).max(120),
    minPercent: percentageSchema,
    maxPercent: percentageSchema.nullable(),
  })
  .strict()
  .refine((band) => band.maxPercent === null || band.maxPercent > band.minPercent, {
    path: ["maxPercent"],
    message: "The maximum must be greater than the minimum.",
  });

export const incomeBandSettingsSchema = z
  .object({
    currency: supportedCurrencyCodeSchema.default("USD"),
    annualGuidelines: z
      .object({
        householdSizes1To8: z.array(annualAmountSchema).length(8),
        additionalMember: annualAmountSchema,
      })
      .strict(),
    bands: z.array(incomeBandSchema).max(100),
  })
  .strict()
  .superRefine(({ bands }, context) => {
    const ids = new Set<string>();
    for (const [index, band] of bands.entries()) {
      if (ids.has(band.id)) {
        context.addIssue({
          code: "custom",
          path: ["bands", index, "id"],
          message: "Income band IDs must be unique.",
        });
      }
      ids.add(band.id);
    }

    for (const [index, band] of bands.entries()) {
      const overlapping = bands.find(
        (candidate, candidateIndex) =>
          candidateIndex !== index &&
          candidate.minPercent >= band.minPercent &&
          (band.maxPercent === null || candidate.minPercent < band.maxPercent),
      );
      if (overlapping) {
        context.addIssue({
          code: "custom",
          path: ["bands", index, "minPercent"],
          message: "This range overlaps another percentage band.",
        });
      }
    }
  });

export const defaultIncomeBandSettings: IncomeBandSettings = {
  currency: "USD",
  annualGuidelines: {
    householdSizes1To8: [15_960, 21_640, 27_320, 33_000, 38_680, 44_360, 50_040, 55_720],
    additionalMember: 5_680,
  },
  bands: [],
};

export const incomeBandResponseSchema = z
  .object({ id: z.string(), label: z.string() })
  .strict()
  .nullable();

export type IncomeBand = z.infer<typeof incomeBandSchema>;
export type IncomeBandSettings = z.infer<typeof incomeBandSettingsSchema>;
export type IncomeBandSettingsInput = ExactOptionalProperties<
  z.input<typeof incomeBandSettingsSchema>
>;
export type IncomeBandResponse = z.infer<typeof incomeBandResponseSchema>;

export function calculateMonthlyTotal(amounts: readonly number[]): number {
  const cents = amounts.reduce((total, amount) => total + Math.round(amount * 100), 0);
  return cents / 100;
}

export function annualPovertyGuideline(
  householdSize: number,
  settings: IncomeBandSettings,
): number {
  const normalizedSize = Math.max(1, Math.trunc(householdSize));
  const knownGuideline =
    settings.annualGuidelines.householdSizes1To8[Math.min(normalizedSize, 8) - 1];
  if (knownGuideline === undefined) {
    return 0;
  }
  return (
    knownGuideline + Math.max(0, normalizedSize - 8) * settings.annualGuidelines.additionalMember
  );
}

export function findIncomeBand(
  monthlyIncomeTotal: number,
  householdSize: number,
  settings: IncomeBandSettings,
) {
  const annualGuideline = annualPovertyGuideline(householdSize, settings);
  if (annualGuideline <= 0) {
    return null;
  }
  const percentOfGuideline = (monthlyIncomeTotal * 12 * 100) / annualGuideline;
  const band = settings.bands.find(
    (candidate) =>
      percentOfGuideline >= candidate.minPercent &&
      (candidate.maxPercent === null || percentOfGuideline < candidate.maxPercent),
  );
  return band ? { id: band.id, label: band.label } : null;
}
