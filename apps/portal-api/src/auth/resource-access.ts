import type { AccessPermission, RecentItemType } from "@thecaringplace/open-pantry-contracts";

const resourceAccess: Record<RecentItemType, Record<string, AccessPermission[]>> = {
  page: { GET: [] },
  person: {
    GET: ["readContent", "manageOperations", "manageFundraising"],
    POST: ["writeContent", "manageOperations", "manageFundraising"],
    PATCH: ["writeContent", "manageOperations", "manageFundraising"],
    DELETE: ["writeContent", "manageOperations"],
  },
  visit: {
    GET: ["readContent"],
    POST: ["writeContent"],
    PATCH: ["writeContent"],
    DELETE: ["writeContent"],
  },
  facility: {
    GET: ["readContent", "manageOperations"],
    POST: ["manageOperations"],
    PATCH: ["manageOperations"],
    DELETE: ["manageOperations"],
  },
  service: {
    GET: ["readContent", "manageOperations"],
    POST: ["manageOperations"],
    PATCH: ["manageOperations"],
    DELETE: ["manageOperations"],
  },
  serviceCategory: {
    GET: ["readContent", "manageOperations"],
    POST: ["manageOperations"],
    PATCH: ["manageOperations"],
    DELETE: ["manageOperations"],
  },
  user: {
    GET: ["manageUsers"],
    POST: ["manageUsers"],
    PATCH: ["manageUsers"],
    DELETE: ["manageUsers"],
  },
  timeEntry: {
    GET: ["readContent"],
    POST: ["writeContent"],
    PATCH: ["writeContent"],
    DELETE: ["writeContent"],
  },
  myTimeEntry: { GET: [] },
  report: { GET: ["viewReports"] },
  campaign: { GET: ["manageFundraising"] },
  donation: { GET: ["manageFundraising"] },
};

export function hasResourceAccess(
  access: AccessPermission[],
  type: RecentItemType,
  method: string,
): boolean {
  const required = resourceAccess[type][method.toUpperCase()];
  return (
    required !== undefined &&
    (required.length === 0 ||
      required.some(
        (permission) =>
          access.includes(permission) ||
          (permission === "readContent" && access.includes("writeContent")),
      ))
  );
}
