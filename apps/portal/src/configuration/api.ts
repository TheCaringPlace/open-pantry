import {
  systemConfigurationSchema,
  type SystemConfiguration,
} from "@thecaringplace/open-pantry-contracts";
import { requestJson } from "@thecaringplace/open-pantry-api-client";

export function getSystemConfiguration(): Promise<SystemConfiguration> {
  return requestJson("/api/configuration", {
    parser: (data) => systemConfigurationSchema.parse(data),
  });
}

export function importSystemConfiguration(
  configuration: SystemConfiguration,
): Promise<SystemConfiguration> {
  return requestJson("/api/configuration", {
    method: "PUT",
    body: JSON.stringify(configuration),
    parser: (data) => systemConfigurationSchema.parse(data),
  });
}
