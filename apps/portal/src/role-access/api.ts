import {
  type RoleAccessSettings,
  type RoleAccessSettingsInput,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";

export async function getRoleAccess(): Promise<RoleAccessSettings> {
  return pantryApiClient.GET("/api/roles").then(unwrapApiResponse);
}

export async function updateRoleAccess(
  value: RoleAccessSettingsInput,
): Promise<RoleAccessSettings> {
  return pantryApiClient.PUT("/api/roles", { body: value }).then(unwrapApiResponse);
}
