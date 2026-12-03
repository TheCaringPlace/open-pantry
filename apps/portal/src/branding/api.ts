import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import type { Branding } from "@thecaringplace/open-pantry-contracts";

export function saveBranding(branding: Branding): Promise<Branding> {
  return pantryApiClient.PUT("/api/branding", { body: branding }).then(unwrapApiResponse);
}
