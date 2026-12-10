import { describe, expect, it } from "vitest";
import { householdMemberRelationOptions } from "../src/index.js";

describe("household member relation options", () => {
  it("matches the source relation list in order", () => {
    expect(householdMemberRelationOptions).toEqual([
      { value: "Aunt / Uncle", label: "Aunt / Uncle" },
      { value: "Brother / Sister", label: "Brother / Sister" },
      { value: "Child / stepchild", label: "Child / stepchild" },
      { value: "Cousin", label: "Cousin" },
      { value: "Grandchild", label: "Grandchild" },
      { value: "Grandniece / grandnephew", label: "Grandniece / grandnephew" },
      { value: "Niece / nephew", label: "Niece / nephew" },
      { value: "Parent", label: "Parent" },
      { value: "Partner / spouse", label: "Partner / spouse" },
      { value: "Roommates", label: "Roommates" },
      { value: "Sibling", label: "Sibling" },
    ]);
  });
});
