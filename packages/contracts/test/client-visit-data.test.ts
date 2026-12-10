import { describe, expect, it } from "vitest";
import { clientVisitDataFieldsSchema } from "../src/client-visit-data.js";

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
