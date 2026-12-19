import { describe, expect, it } from "vitest";
import { brandingSchema, defaultBranding } from "../src/branding.js";

describe("brandingSchema logo URL", () => {
  it("accepts an empty URL", () => {
    expect(brandingSchema.parse({ ...defaultBranding, logoUrl: "" }).logoUrl).toBe("");
  });

  it("trims a valid URL", () => {
    const branding = brandingSchema.parse({
      ...defaultBranding,
      logoUrl: " https://example.test/logo.svg ",
    });

    expect(branding.logoUrl).toBe("https://example.test/logo.svg");
  });

  it("rejects an invalid URL", () => {
    expect(brandingSchema.safeParse({ ...defaultBranding, logoUrl: "not a URL" }).success).toBe(
      false,
    );
  });
});
