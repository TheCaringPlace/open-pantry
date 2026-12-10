import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import {
  incomeBandSettingsSchema,
  type IncomeBandSettings,
  type IncomeBandSettingsInput,
} from "@thecaringplace/open-pantry-contracts";

export async function getIncomeBandSettings(): Promise<IncomeBandSettings> {
  const response = await pantryApiClient.GET("/api/income-bands").then(unwrapApiResponse);
  return incomeBandSettingsSchema.parse(response);
}

export async function saveIncomeBandSettings(
  settings: IncomeBandSettingsInput,
): Promise<IncomeBandSettings> {
  const validatedSettings = incomeBandSettingsSchema.parse(settings);
  const response = await pantryApiClient
    .PUT("/api/income-bands", { body: validatedSettings })
    .then(unwrapApiResponse);
  return incomeBandSettingsSchema.parse(response);
}
