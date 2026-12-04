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

  it("rejects unsupported types and malformed references", () => {
    expect(() =>
      recentItemReferenceSchema.parse({
        type: "page",
        link: "/portal/branding",
        extra: "not allowed",
      }),
    ).toThrow();
    expect(() =>
      recentItemReferenceSchema.parse({ type: "unknown", link: "/portal/branding" }),
    ).toThrow();
  });
});
