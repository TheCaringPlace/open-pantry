import { describe, expect, it } from "vitest";
import { donationFieldsSchema } from "../src/donations.js";
import { FormConfigurationError, resolveForms } from "../src/form-fields.js";

const validDonation = {
  personId: "person-1",
  campaignId: null,
  date: "2026-12-01",
  amount: 0,
  type: "General",
};

describe("donation schema", () => {
  it("accepts zero amount and defaults the optional campaign to null", () => {
    expect(donationFieldsSchema.parse({ ...validDonation, campaignId: undefined })).toMatchObject(
      validDonation,
    );
  });

  it("rejects negative or fractional-cent amounts and invalid dates", () => {
    expect(donationFieldsSchema.safeParse({ ...validDonation, amount: -1 }).success).toBe(false);
    expect(donationFieldsSchema.safeParse({ ...validDonation, amount: 1.001 }).success).toBe(false);
    expect(donationFieldsSchema.safeParse({ ...validDonation, date: "not-a-date" }).success).toBe(
      false,
    );
  });

  it("exposes type options through the standard donation field configuration", () => {
    const typeField = resolveForms({ forms: [] }).forms.donation.fields.find(
      ({ key }) => key === "type",
    );
    expect(typeField?.fieldType).toBe("select");
    expect(typeField?.options).toEqual([
      { label: "General", value: "General" },
      { label: "Pledge", value: "Pledge" },
      { label: "Grant", value: "Grant" },
    ]);
  });

  it("does not allow all donation type options to be removed", () => {
    expect(() =>
      resolveForms({
        forms: [
          {
            entityType: "donation",
            overrides: [{ key: "type", options: [] }],
            customFields: [],
          },
        ],
      }),
    ).toThrowError(
      new FormConfigurationError("Donation type must have at least one configured option."),
    );
  });
});
