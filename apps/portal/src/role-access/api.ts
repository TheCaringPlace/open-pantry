import {
  roleAccessSettingsSchema,
  type RoleAccessSettings,
} from "@thecaringplace/open-pantry-contracts";
import { requestJson } from "@thecaringplace/open-pantry-api-client";

export async function getRoleAccess(): Promise<RoleAccessSettings> {
  return requestJson("/api/role-access", {
    parser: (data) => roleAccessSettingsSchema.parse(data),
  });
}

export async function updateRoleAccess(value: RoleAccessSettings): Promise<RoleAccessSettings> {
  const body = roleAccessSettingsSchema.parse(value);
  return requestJson("/api/role-access", {
    method: "PUT",
    body: JSON.stringify(body),
    parser: (data) => roleAccessSettingsSchema.parse(data),
  });
}
