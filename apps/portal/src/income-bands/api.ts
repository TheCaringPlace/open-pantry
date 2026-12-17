import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import {
  incomeBandSettingsSchema,
  hudPreviewSchema,
  hudRegionOptionsSchema,
  hudSyncStatusSchema,
  type HudPreviewRequest,
  type HudRegionQuery,
  type IncomeBandSettings,
} from "@thecaringplace/open-pantry-contracts";

export async function getIncomeBandSettings(): Promise<IncomeBandSettings> {
  const response = await pantryApiClient.GET("/api/income-bands").then(unwrapApiResponse);
  return incomeBandSettingsSchema.parse(response);
}

export async function getHudSyncStatus() {
  const response = await pantryApiClient.GET("/api/income-bands/hud").then(unwrapApiResponse);
  return hudSyncStatusSchema.parse(response);
}

export async function getHudRegions(scope: HudRegionQuery["scope"]) {
  const response = await pantryApiClient
    .GET("/api/income-bands/hud/regions", { params: { query: { scope } } })
    .then(unwrapApiResponse);
  return hudRegionOptionsSchema.parse(response);
}

export async function previewHudIncomeBands(region: HudPreviewRequest["region"]) {
  const response = await pantryApiClient
    .POST("/api/income-bands/hud/preview", { body: { region } })
    .then(unwrapApiResponse);
  return hudPreviewSchema.parse(response);
}

export async function saveIncomeBandSettings(
  settings: IncomeBandSettings,
): Promise<IncomeBandSettings> {
  const { hudRegion, ...validatedSettings } = incomeBandSettingsSchema.parse(settings);
  const response = await pantryApiClient
    .PUT("/api/income-bands", {
      body: { ...validatedSettings, ...(hudRegion ? { hudRegion } : {}) },
    })
    .then(unwrapApiResponse);
  return incomeBandSettingsSchema.parse(response);
}
