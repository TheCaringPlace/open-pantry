import {
  allAccessPermissions,
  type AccessPermission,
  type RoleAccessSettings,
} from "@thecaringplace/open-pantry-contracts";

export interface PermissionContext {
  roles: string[];
  access: AccessPermission[];
}

export function permissionsForRole(
  configuration: RoleAccessSettings,
  roleId: string,
): AccessPermission[] {
  if (roleId === "admin") {
    return [...allAccessPermissions];
  }
  return configuration.roles.find((role) => role.id === roleId)?.permissions ?? [];
}

export function hasPermission(
  context: PermissionContext | null | undefined,
  permission: AccessPermission,
): boolean {
  if (!context) {
    return false;
  }
  return (
    context.roles.includes("admin") ||
    context.access.includes(permission) ||
    (permission === "readContent" && context.access.includes("writeContent"))
  );
}

export function hasAnyPermission(
  context: PermissionContext | null | undefined,
  permissions: readonly AccessPermission[],
): boolean {
  if (!context) {
    return false;
  }
  return (
    context.roles.includes("admin") ||
    permissions.some((permission) => hasPermission(context, permission))
  );
}

export function hasAllPermissions(
  context: PermissionContext | null | undefined,
  permissions: readonly AccessPermission[],
): boolean {
  if (!context) {
    return false;
  }
  return (
    context.roles.includes("admin") ||
    permissions.every((permission) => context.access.includes(permission))
  );
}

export function canManageOperations(context: PermissionContext | null | undefined): boolean {
  return hasPermission(context, "manageOperations");
}

export function canReadContent(context: PermissionContext | null | undefined): boolean {
  return hasPermission(context, "readContent");
}

export function canWriteContent(context: PermissionContext | null | undefined): boolean {
  return hasPermission(context, "writeContent");
}

export function canManageFundraising(context: PermissionContext | null | undefined): boolean {
  return hasPermission(context, "manageFundraising");
}
