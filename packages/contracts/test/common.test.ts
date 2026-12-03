import { describe, expect, it } from "vitest";
import { z } from "zod";
import { nameFields } from "../src/common.js";

describe("shared name fields", () => {
  const schema = z.object(nameFields);

  it("preserves nullable first and last names and a nullable middle name", () => {
    expect(schema.parse({ firstName: null, middleName: null, lastName: null })).toEqual({
      firstName: null,
      middleName: null,
      lastName: null,
    });
  });

  it("defaults an omitted middle name to an empty string", () => {
    expect(schema.parse({ firstName: null, lastName: null })).toEqual({
      firstName: null,
      middleName: "",
      lastName: null,
    });
  });

  it("exposes the names as optional and nullable form fields", () => {
    expect(nameFields.firstName.meta()).toMatchObject({ required: false, nullable: true });
    expect(nameFields.middleName.meta()).toMatchObject({ required: false, nullable: true });
    expect(nameFields.lastName.meta()).toMatchObject({ required: false, nullable: true });
  });
});
