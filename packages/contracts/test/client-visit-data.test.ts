import { describe, expect, it } from "vitest";
import { clientVisitDataFieldsSchema } from "../src/client-visit-data.js";
import { getBuiltinFieldDefinitions, resolveForms } from "../src/form-fields.js";

function categoryLabels(key: "income" | "expense"): string[] {
  const field = resolveForms({ forms: [] }).forms.person.fields.find((item) => item.key === key);
  if (!field) {
    throw new Error(`The built-in ${key} field should exist.`);
  }
  return field.options.map(({ label }) => label);
}

describe("client visit income and expense defaults", () => {
  it("matches the source income list", () => {
    expect(categoryLabels("income")).toEqual([
      "Child support",
      "Employment income",
      "Food stamps",
      "Food stamps - applied for but not receiving",
      "Medicaid",
      "Medicare",
      "No financial resources",
      "Other",
      "Pension",
      "Social Security",
      "Social Security Disability Insurance (SSDI)",
      "Supplemental Security Income (SSI)",
      "Unemployment benefits",
      "Veterans benefits",
      "Welfare / cash benefit / TANF",
      "WIC",
      "WIC - applied for but not receiving",
    ]);
  });

  it("matches the source expense list", () => {
    expect(categoryLabels("expense")).toEqual([
      "Cable",
      "Car insurance",
      "Car payment",
      "Child Care",
      "credit/loans",
      "Gas / electric",
      "Homeowners insurance",
      "Life insurance",
      "Medical expenses",
      "Mortgage",
      "Phone",
      "Rent",
      "Taxes",
      "Water",
      "Other",
      "Transportation",
    ]);
  });
});

describe("client visit data fields", () => {
  it("uses the source referral values as the referral source options", () => {
    expect(clientVisitDataFieldsSchema.shape.referralSource.meta()?.options).toEqual([
      { value: "Church", label: "Church" },
      { value: "Family member", label: "Family member" },
      { value: "Friend / neighbor", label: "Friend / neighbor" },
      { value: "Other", label: "Other" },
      { value: "Other social service staff", label: "Other social service staff" },
      { value: "Police", label: "Police" },
      { value: "Previous client", label: "Previous client" },
      { value: "School", label: "School" },
      { value: "Self", label: "Self" },
    ]);
  });
});

describe("presenting need field options", () => {
  it("matches the source presenting-need list", () => {
    const field = getBuiltinFieldDefinitions("person").find(({ key }) => key === "presentingNeed");

    expect(field?.options).toEqual([
      { value: "food", label: "Food" },
      { value: "housing", label: "Housing" },
      { value: "clothing", label: "Clothing" },
      { value: "transportation", label: "Transportation" },
      { value: "other", label: "Other" },
    ]);
  });
});

describe("presenting need field options", () => {
  it("matches the source presenting-need list", () => {
    const field = getBuiltinFieldDefinitions("person").find(({ key }) => key === "presentingNeed");

    expect(field?.options).toEqual([
      { value: "food", label: "Food" },
      { value: "housing", label: "Housing" },
      { value: "clothing", label: "Clothing" },
      { value: "transportation", label: "Transportation" },
      { value: "other", label: "Other" },
    ]);
  });
});
