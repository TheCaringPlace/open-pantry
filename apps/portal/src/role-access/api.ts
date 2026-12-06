import {
  type RoleAccessSettings,
  type RoleAccessSettingsInput,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";

export async function getRoleAccess(): Promise<RoleAccessSettings> {
  return pantryApiClient.GET("/api/role-access").then(unwrapApiResponse);
}

export async function updateRoleAccess(
  value: RoleAccessSettingsInput,
): Promise<RoleAccessSettings> {
  return pantryApiClient.PUT("/api/role-access", { body: value }).then(unwrapApiResponse);
}
