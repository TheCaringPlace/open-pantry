import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import {
  type IncomeBandSettings,
  type IncomeBandSettingsInput,
} from "@thecaringplace/open-pantry-contracts";

export async function getIncomeBandSettings(): Promise<IncomeBandSettings> {
  return pantryApiClient.GET("/api/income-bands").then(unwrapApiResponse);
}

export async function saveIncomeBandSettings(
  settings: IncomeBandSettingsInput,
): Promise<IncomeBandSettings> {
  return pantryApiClient.PUT("/api/income-bands", { body: settings }).then(unwrapApiResponse);
}
