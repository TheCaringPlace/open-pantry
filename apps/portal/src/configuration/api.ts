import {
  systemConfigurationSchema,
  type SystemConfiguration,
  type SystemConfigurationInput,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";

export function getSystemConfiguration(): Promise<SystemConfiguration> {
  return pantryApiClient
    .GET("/api/configuration")
    .then(unwrapApiResponse)
    .then((configuration) => systemConfigurationSchema.parse(configuration));
}

export function importSystemConfiguration(
  configuration: SystemConfiguration | SystemConfigurationInput,
): Promise<SystemConfiguration> {
  // JSON serialization strips optional undefined properties from the server's parsed response shape.
  const validatedConfiguration = systemConfigurationSchema.parse(configuration);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const body = JSON.parse(JSON.stringify(validatedConfiguration)) as SystemConfigurationInput;
  return pantryApiClient
    .PUT("/api/configuration", {
      body,
    })
    .then(unwrapApiResponse)
    .then((result) => systemConfigurationSchema.parse(result));
}
