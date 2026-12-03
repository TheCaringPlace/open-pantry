import type { SystemConfiguration } from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import type { paths } from "@thecaringplace/open-pantry-contracts/generated/api";

export type SystemConfigurationInput = NonNullable<
  paths["/api/configuration"]["put"]["requestBody"]
>["content"]["application/json"];

export function getSystemConfiguration(): Promise<SystemConfiguration> {
  return pantryApiClient.GET("/api/configuration").then(unwrapApiResponse);
}

export function importSystemConfiguration(
  configuration: SystemConfigurationInput,
): Promise<SystemConfiguration> {
  return pantryApiClient
    .PUT("/api/configuration", {
      body: configuration,
    })
    .then(unwrapApiResponse);
}
