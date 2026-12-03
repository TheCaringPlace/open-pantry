import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { type IncomeBandSettings } from "@thecaringplace/open-pantry-contracts";
import type { paths } from "@thecaringplace/open-pantry-contracts/generated/api";

export type IncomeBandSettingsInput = NonNullable<
  paths["/api/income-bands"]["put"]["requestBody"]
>["content"]["application/json"];

export async function getIncomeBandSettings(): Promise<IncomeBandSettings> {
  return pantryApiClient.GET("/api/income-bands").then(unwrapApiResponse);
}

export async function saveIncomeBandSettings(
  settings: IncomeBandSettingsInput,
): Promise<IncomeBandSettings> {
  return pantryApiClient.PUT("/api/income-bands", { body: settings }).then(unwrapApiResponse);
}
