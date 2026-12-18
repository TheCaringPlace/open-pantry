import type { Person } from "./people.js";

export * from "./api.js";
export * from "./attachments.js";
export * from "./branding.js";
export * from "./common.js";
export * from "./client-visit-data.js";
export * from "./campaigns.js";
export * from "./configuration.js";
export * from "./donations.js";
export * from "./facilities.js";
export * from "./fields.js";
export * from "./financial-reports.js";
export * from "./form-fields.js";
export * from "./household-members.js";
export * from "./income-bands.js";
export * from "./personal-access-tokens.js";
export * from "./notes.js";
export * from "./orders.js";
export * from "./people.js";
export * from "./role-access.js";
export * from "./reports.js";
export * from "./recent-items.js";
export * from "./service-category.js";
export * from "./service-definitions.js";
export * from "./time-entry.js";
export * from "./users.js";
export * from "./visits.js";

export function formatName(
  person: Partial<Pick<Person, "firstName" | "middleName" | "lastName" | "id">>,
) {
  return (
    [person.firstName, person.middleName, person.lastName].filter(Boolean).join(" ") ||
    person.id ||
    ""
  );
}
