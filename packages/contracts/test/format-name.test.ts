import { describe, expect, it } from "vitest";
import { formatName } from "../src/index.js";

describe("formatName", () => {
  it("joins the available name parts", () => {
    expect(
      formatName({ firstName: "Sam", middleName: "Q", lastName: "Example", id: "vol-1" }),
    ).toBe("Sam Q Example");
  });

  it("falls back to the person ID when no name parts are available", () => {
    expect(formatName({ id: "vol-1" })).toBe("vol-1");
  });

  it("returns an empty string when neither name parts nor ID are available", () => {
    expect(formatName({})).toBe("");
  });
});
