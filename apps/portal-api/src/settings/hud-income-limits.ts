import { z } from "zod";
import {
  hudPreviewSchema,
  hudRegionIdSchema,
  hudRegionOptionsSchema,
  type HudPreviewRequest,
  type HudRegionQuery,
} from "@thecaringplace/open-pantry-contracts";

const hudApiRoot = "https://www.huduser.gov/hudapi/public/";
const hudEnvelopeSchema = z.object({ data: z.unknown() });
const householdSizes = [1, 2, 3, 4, 5, 6, 7, 8];
const hudNumberSchema = z
  .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().nonnegative());

const hudCategories = [
  {
    field: "extremely_low",
    prefix: "il30",
    id: "extremely-low-income",
    label: "Extremely Low Income",
  },
  { field: "very_low", prefix: "il50", id: "very-low-income", label: "Very Low Income" },
  { field: "low", prefix: "il80", id: "low-income", label: "Low Income" },
] as const;

export class HudRequestError extends Error {}

async function requestHud(token: string, url: URL): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 401 || response.status === 403) {
    throw new HudRequestError(
      "HUD rejected the token. Check that it has Income Limits and Fair Market Rents API access.",
    );
  }
  if (response.status === 404) {
    throw new HudRequestError("HUD did not return data for this region. Try another region.");
  }
  if (!response.ok) {
    throw new HudRequestError("HUD is temporarily unavailable. Try again later.");
  }
  return hudEnvelopeSchema.parse(await response.json()).data;
}

export async function listHudRegions(token: string, scope: HudRegionQuery["scope"]) {
  if (scope === "states") {
    const data = await requestHud(token, new URL("fmr/listStates", hudApiRoot));
    const states = z.array(
      z.object({ state_code: z.string().regex(/^[A-Z]{2}$/), state_name: z.string() }),
    );
    return hudRegionOptionsSchema.parse(
      states.parse(data).map(({ state_code, state_name }) => ({
        id: state_code,
        name: state_name,
      })),
    );
  }
  if (scope === "metro") {
    const data = await requestHud(token, new URL("fmr/listMetroAreas", hudApiRoot));
    const areas = z.array(z.object({ cbsa_code: hudRegionIdSchema, area_name: z.string() }));
    return hudRegionOptionsSchema.parse(
      areas.parse(data).map(({ cbsa_code, area_name }) => ({
        id: cbsa_code,
        name: area_name,
      })),
    );
  }
  const url = new URL("fmr/listCounties/", hudApiRoot);
  url.pathname += scope;
  const data = await requestHud(token, url);
  const counties = z.array(
    z.object({
      fips_code: hudRegionIdSchema,
      county_name: z.string(),
      town_name: z.string().nullish(),
    }),
  );
  return hudRegionOptionsSchema.parse(
    counties.parse(data).map(({ fips_code, county_name, town_name }) => ({
      id: fips_code,
      name: town_name ? `${town_name}, ${county_name}` : county_name,
    })),
  );
}

export async function fetchHudIncomeBands(token: string, region: HudPreviewRequest["region"]) {
  const url = new URL("il/data/", hudApiRoot);
  url.pathname += hudRegionIdSchema.parse(region.id);
  const data = await requestHud(token, url);
  const categorySchema = z.record(z.string(), z.unknown());
  const limits = z
    .object({
      year: hudNumberSchema,
      extremely_low: categorySchema,
      very_low: categorySchema,
      low: categorySchema,
    })
    .parse(data);

  return hudPreviewSchema.parse({
    year: limits.year,
    settings: {
      currency: "USD",
      maxHouseholdSize: householdSizes.length,
      hudRegion: region,
      bands: hudCategories.map(({ field, prefix, id, label }) => ({
        id,
        label,
        annualIncomeLimits: householdSizes.map((size) =>
          hudNumberSchema.parse(limits[field][`${prefix}_p${size}`]),
        ),
      })),
    },
  });
}
