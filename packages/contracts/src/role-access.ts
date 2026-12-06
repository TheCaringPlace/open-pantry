import { z } from "zod";
import type { ExactOptionalProperties } from "./common.js";

export const accessPermissionSchema = z.enum([
  "readContent",
  "writeContent",
  "manageOperations",
  "manageFundraising",
  "manageUsers",
  "manageSettings",
  "viewReports",
  "manageFinancials",
]);

export type AccessPermission = z.infer<typeof accessPermissionSchema>;
export const allAccessPermissions: readonly AccessPermission[] = accessPermissionSchema.options;

export const accessRoleSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/),
  label: z.string().trim().min(1).max(80),
  permissions: z.array(accessPermissionSchema),
});

export const roleAccessSettingsSchema = z
  .object({ roles: z.array(accessRoleSchema).max(50) })
  .superRefine(({ roles }, context) => {
    const ids = new Set<string>();
    for (const [index, role] of roles.entries()) {
      if (ids.has(role.id)) {
        context.addIssue({
          code: "custom",
          path: ["roles", index, "id"],
          message: "Role IDs must be unique.",
        });
      }
      ids.add(role.id);
      if (new Set(role.permissions).size !== role.permissions.length) {
        context.addIssue({
          code: "custom",
          path: ["roles", index, "permissions"],
          message: "Permissions must be unique.",
        });
      }
    }
  });

export const defaultRoleAccessSettings = roleAccessSettingsSchema.parse({
  roles: [
    { id: "volunteer", label: "Volunteer", permissions: [] },
    {
      id: "manager",
      label: "Manager",
      permissions: ["readContent", "writeContent", "manageOperations", "manageFundraising"],
    },
  ],
});

export type AccessRole = z.infer<typeof accessRoleSchema>;
export type RoleAccessSettings = z.infer<typeof roleAccessSettingsSchema>;
export type RoleAccessSettingsInput = ExactOptionalProperties<
  z.input<typeof roleAccessSettingsSchema>
>;
