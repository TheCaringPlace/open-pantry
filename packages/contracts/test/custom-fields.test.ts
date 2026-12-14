import { describe, expect, it } from "vitest";
import {
  customFieldDefinitionSchema,
  customFieldKeySchema,
  customFieldsSchema,
} from "../src/fields.js";

describe("custom field keys", () => {
  it("accepts camelCase keys in definitions and stored values", () => {
    expect(customFieldKeySchema.parse("intakeUpdated")).toBe("intakeUpdated");
    expect(
      customFieldDefinitionSchema.parse({
        key: "intakeUpdated",
        label: "Intake updated",
        fieldType: "boolean",
        options: [],
      }).key,
    ).toBe("intakeUpdated");
    expect(customFieldsSchema.parse({ intakeUpdated: true })).toEqual({ intakeUpdated: true });
  });
});
