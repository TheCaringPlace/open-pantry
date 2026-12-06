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
  configuration: SystemConfiguration | SystemConfigurationInput,
): Promise<SystemConfiguration> {
  // JSON serialization strips optional undefined properties from the server's parsed response shape.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const body = JSON.parse(JSON.stringify(configuration)) as SystemConfigurationInput;
  return pantryApiClient
    .PUT("/api/configuration", {
      body,
    })
    .then(unwrapApiResponse);
}
