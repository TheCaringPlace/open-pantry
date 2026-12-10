import { describe, expect, it } from "vitest";
import { personSchema, volunteerBadgeTokenSchema } from "../src/index.js";
import { resolveForms } from "../src/form-fields.js";

const person = {
  id: "person-1",
  createdBy: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedBy: null,
  updatedAt: "2026-01-01T00:00:00.000Z",
  firstName: null,
  lastName: null,
};

describe("person participation roles", () => {
  it("keeps the canonical person schema role-neutral", () => {
    expect(personSchema.parse({ ...person, roles: [] }).roles).toEqual([]);
  });

  it("stores either or both participation roles on one person", () => {
    expect(personSchema.parse({ ...person, roles: ["client"] }).roles).toEqual(["client"]);
    expect(personSchema.parse({ ...person, roles: ["volunteer"] }).roles).toEqual(["volunteer"]);
    const roles = ["client", "volunteer"];
    expect(personSchema.parse({ ...person, roles }).roles).toEqual(roles);
  });
});

describe("person form defaults", () => {
  it("exposes ID type options matching the source ID types", () => {
    const idTypeField = resolveForms({ forms: [] }).forms.person.fields.find(
      ({ key }) => key === "idType",
    );
    expect(idTypeField?.options).toEqual([
      { value: "drivers_license", label: "Drivers license" },
      { value: "other", label: "Other" },
      { value: "state_id", label: "State ID" },
    ]);
  });
});

describe("volunteer badge tokens", () => {
  it("accepts only 24-digit numeric tokens", () => {
    expect(volunteerBadgeTokenSchema.safeParse("1".repeat(24)).success).toBe(true);
    expect(volunteerBadgeTokenSchema.safeParse("1".repeat(23)).success).toBe(false);
    expect(volunteerBadgeTokenSchema.safeParse("1".repeat(39)).success).toBe(false);
    expect(volunteerBadgeTokenSchema.safeParse("A".repeat(43)).success).toBe(false);
  });
});
