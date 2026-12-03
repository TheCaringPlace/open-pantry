import { type RoleAccessSettings } from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import type { paths } from "@thecaringplace/open-pantry-contracts/generated/api";

export type RoleAccessSettingsInput = NonNullable<
  paths["/api/role-access"]["put"]["requestBody"]
>["content"]["application/json"];

export async function getRoleAccess(): Promise<RoleAccessSettings> {
  return pantryApiClient.GET("/api/role-access").then(unwrapApiResponse);
}

export async function updateRoleAccess(
  value: RoleAccessSettingsInput,
): Promise<RoleAccessSettings> {
  return pantryApiClient.PUT("/api/role-access", { body: value }).then(unwrapApiResponse);
}
