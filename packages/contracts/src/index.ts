import { Client } from "./clients.js";
import { Volunteer } from "./volunteers.js";

export * from "./api.js";
export * from "./branding.js";
export * from "./clients.js";
export * from "./common.js";
export * from "./configuration.js";
export * from "./facilities.js";
export * from "./fields.js";
export * from "./financial-reports.js";
export * from "./form-fields.js";
export * from "./households.js";
export * from "./income-bands.js";
export * from "./personal-access-tokens.js";
export * from "./role-access.js";
export * from "./reports.js";
export * from "./service-category.js";
export * from "./service-definitions.js";
export * from "./time-entry.js";
export * from "./users.js";
export * from "./volunteers.js";
export * from "./visits.js";

export function formatName(
  person:
    | Partial<Pick<Volunteer, "firstName" | "middleName" | "lastName" | "id">>
    | Partial<Pick<Client, "firstName" | "middleName" | "lastName" | "id">>,
) {
  return (
    [person.firstName, person.middleName, person.lastName].filter(Boolean).join(" ") ||
    person.id ||
    ""
  );
}
