import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  allAccessPermissions,
  type RoleAccessSettings,
} from "@thecaringplace/open-pantry-contracts";
import {
  canManageOperations,
  canReadContent,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  permissionsForRole,
} from "@thecaringplace/open-pantry-portal-api/auth/permissions.js";

const roleAccess: RoleAccessSettings = {
  roles: [
    { id: "reader", label: "Reader", permissions: ["readContent"] },
    { id: "writer", label: "Writer", permissions: ["writeContent"] },
    { id: "operator", label: "Operator", permissions: ["manageOperations"] },
  ],
};

describe("portal permissions", () => {
  it("resolves configured roles and grants administrators every permission", () => {
    assert.deepEqual(permissionsForRole(roleAccess, "reader"), ["readContent"]);
    assert.deepEqual(permissionsForRole(roleAccess, "unknown"), []);
    assert.deepEqual(permissionsForRole(roleAccess, "admin"), allAccessPermissions);
  });

  it("applies permission implication and role overrides consistently", () => {
    const writer = { roles: ["writer"], access: permissionsForRole(roleAccess, "writer") };
    const operator = {
      roles: ["operator"],
      access: permissionsForRole(roleAccess, "operator"),
    };
    const administrator = { roles: ["admin"], access: [] };

    assert.equal(hasPermission(writer, "readContent"), true);
    assert.equal(canReadContent(writer), true);
    assert.equal(canManageOperations(operator), true);
    assert.equal(hasPermission(administrator, "manageUsers"), true);
    assert.equal(hasPermission(null, "readContent"), false);
  });

  it("supports any-of and all-of checks for route policies", () => {
    const reader = { roles: ["reader"], access: permissionsForRole(roleAccess, "reader") };

    assert.equal(hasAnyPermission(reader, ["manageOperations", "readContent"]), true);
    assert.equal(hasAnyPermission(reader, ["manageOperations", "manageUsers"]), false);
    assert.equal(hasAllPermissions(reader, ["readContent"]), true);
    assert.equal(hasAllPermissions(reader, ["readContent", "manageUsers"]), false);
    assert.equal(hasAllPermissions(null, []), false);
  });
});
