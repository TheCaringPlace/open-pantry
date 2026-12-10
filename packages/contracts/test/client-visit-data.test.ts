import { describe, expect, it } from "vitest";
import { resolveForms } from "../src/form-fields.js";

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
