import { describe, expect, it } from "vitest";
import { clientVisitDataFieldsSchema } from "../src/client-visit-data.js";
import { getBuiltinFieldDefinitions } from "../src/form-fields.js";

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
