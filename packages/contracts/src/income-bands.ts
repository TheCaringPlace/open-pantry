import { z } from "zod";
import { currencies } from "fresh-currency-codes";
import type { ExactOptionalProperties } from "./common.js";

const annualIncomeLimitSchema = z.number().finite().nonnegative().max(59_999_999_999);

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
const supportedCurrencyCodeSet = new Set(supportedCurrencyCodes);
export const supportedCurrencyCodeSchema = z
  .string()
  .refine((code) => supportedCurrencyCodeSet.has(code), "Choose a supported ISO currency code.");

function toNonEmptyTuple<T>(values: T[]): [T, ...T[]] {
  const [first, ...rest] = values;
  if (first === undefined) {
    throw new Error("At least one supported currency is required.");
  }
  return [first, ...rest];
}

export const incomeBandSchema = z.object({
  id: z
    .string()
    .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/)
    .max(80),
  label: z.string().trim().min(1).max(120),
  annualIncomeLimits: z.array(annualIncomeLimitSchema).max(100),
});

const hudStateCodeSchema = z.string().regex(/^[A-Z]{2}$/);
export const hudRegionIdSchema = z.string().regex(/^(?:[0-9]{10}|METRO[0-9]{5}[A-Z][0-9]{5})$/);
const hudRegionSchema = z.object({
  id: hudRegionIdSchema,
  name: z.string().trim().min(1),
  state: hudStateCodeSchema.nullable(),
});

export const hudSyncStatusSchema = z.object({ enabled: z.boolean() });
export const hudRegionQuerySchema = z.object({
  scope: z.union([z.literal("states"), z.literal("metro"), hudStateCodeSchema]),
});
export const hudRegionOptionsSchema = z.array(
  z.object({ id: z.string(), name: z.string().trim().min(1) }),
);
export const hudPreviewRequestSchema = z.object({ region: hudRegionSchema });

export const incomeBandSettingsSchema = z
  .object({
    currency: supportedCurrencyCodeSchema.default("USD"),
    maxHouseholdSize: z.number().int().positive().max(100).default(8),
    bands: z.array(incomeBandSchema).max(100),
    hudRegion: hudRegionSchema.optional(),
  })
  .superRefine(({ maxHouseholdSize, bands }, context) => {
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

      const expectedLimitCount = maxHouseholdSize;
      if (band.annualIncomeLimits.length !== expectedLimitCount) {
        context.addIssue({
          code: "custom",
          path: ["bands", index, "annualIncomeLimits"],
          message: "Supply one annual income limit for each household size.",
        });
      }

      const previous = bands[index - 1];
      if (previous) {
        for (let sizeIndex = 0; sizeIndex < expectedLimitCount; sizeIndex += 1) {
          const previousLimit = previous.annualIncomeLimits[sizeIndex];
          const limit = band.annualIncomeLimits[sizeIndex];
          if (previousLimit === undefined || limit === undefined || limit < previousLimit) {
            context.addIssue({
              code: "custom",
              path: ["bands", index, "annualIncomeLimits", sizeIndex],
              message: "Each band's limits must be at least as high as the previous band's.",
            });
          }
        }
      }
    }
  });

export const hudPreviewSchema = z.object({
  year: z.number().int().positive(),
  settings: incomeBandSettingsSchema,
});

export type HudRegionQuery = z.infer<typeof hudRegionQuerySchema>;
export type HudPreviewRequest = z.infer<typeof hudPreviewRequestSchema>;
export type HudIncomeBandPreview = z.infer<typeof hudPreviewSchema>;

export const defaultIncomeBandSettings: IncomeBandSettings = {
  currency: "USD",
  maxHouseholdSize: 8,
  bands: [],
};

export const incomeBandResponseSchema = z.object({ id: z.string(), label: z.string() }).nullable();

export type IncomeBandSettings = z.infer<typeof incomeBandSettingsSchema>;
export type IncomeBand = z.infer<typeof incomeBandSchema>;
export type IncomeBandSettingsInput = ExactOptionalProperties<
  z.input<typeof incomeBandSettingsSchema>
>;
export type IncomeBandResponse = z.infer<typeof incomeBandResponseSchema>;

export function calculateMonthlyTotal(amounts: readonly number[]): number {
  return amounts.reduce((total, amount) => total + amount, 0);
}

export function annualIncomeLimit(
  householdSize: number,
  band: IncomeBand,
  maxHouseholdSize: number,
): number | null {
  const size = Math.max(1, Math.trunc(householdSize));
  return size > maxHouseholdSize ? null : (band.annualIncomeLimits[size - 1] ?? null);
}

export function findIncomeBand(
  monthlyIncomeTotal: number,
  householdSize: number,
  settings: IncomeBandSettings,
) {
  const annualIncome = monthlyIncomeTotal * 12;
  const matchingBand = settings.bands.find((band) => {
    const limit = annualIncomeLimit(householdSize, band, settings.maxHouseholdSize);
    return limit !== null && annualIncome <= limit;
  });
  if (matchingBand) {
    return { id: matchingBand.id, label: matchingBand.label };
  }
  return null;
}
