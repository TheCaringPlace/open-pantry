import { recentItemReferenceSchema } from "@thecaringplace/open-pantry-contracts";
import { describe, expect, it } from "vitest";

describe("recent item references", () => {
  it("accepts typed entities with optional IDs and static pages without IDs", () => {
    expect(
      recentItemReferenceSchema.parse({
        type: "person",
        id: "person-1",
        link: "/portal/people/person-1/visits",
      }),
    ).toEqual({
      type: "person",
      id: "person-1",
      link: "/portal/people/person-1/visits",
    });
    expect(
      recentItemReferenceSchema.parse({
        type: "page",
        link: "/portal/financials/summaries",
      }),
    ).toEqual({
      type: "page",
      link: "/portal/financials/summaries",
    });
  });

  it("strips unrecognized fields", () => {
    expect(
      recentItemReferenceSchema.parse({
        type: "page",
        link: "/portal/branding",
        extra: "ignored",
      }),
    ).toEqual({ type: "page", link: "/portal/branding" });
  });

  it("rejects unsupported types", () => {
    expect(() =>
      recentItemReferenceSchema.parse({ type: "unknown", link: "/portal/branding" }),
    ).toThrow();
  });
});
