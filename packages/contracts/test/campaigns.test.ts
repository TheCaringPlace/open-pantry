import { describe, expect, it } from "vitest";
import { campaignDetailsSchema, campaignSchema } from "../src/campaigns.js";

const validCampaign = {
  name: "Community food drive",
  description: "A seasonal campaign.",
  startDate: "2026-12-01",
  endDate: "2026-12-31",
  target: 250,
};

describe("campaign schema", () => {
  it("accepts campaign details", () => {
    expect(campaignDetailsSchema.parse(validCampaign)).toMatchObject(validCampaign);
    expect(
      campaignDetailsSchema.parse({
        name: "Community food drive",
        startDate: "2026-12-01",
        endDate: "2026-12-31",
        target: 0,
      }),
    ).toMatchObject({ description: "" });
  });

  it("accepts campaigns without either or both dates", () => {
    expect(
      campaignDetailsSchema.parse({
        name: "Ongoing campaign",
        target: 0,
      }),
    ).toMatchObject({ startDate: null, endDate: null });
    expect(campaignDetailsSchema.parse({ ...validCampaign, startDate: null })).toMatchObject({
      startDate: null,
    });
    expect(campaignDetailsSchema.parse({ ...validCampaign, endDate: null })).toMatchObject({
      endDate: null,
    });
  });

  it("rejects reversed dates and negative targets", () => {
    expect(
      campaignDetailsSchema.safeParse({ ...validCampaign, endDate: "2026-11-30" }).success,
    ).toBe(false);
    expect(campaignDetailsSchema.safeParse({ ...validCampaign, target: -1 }).success).toBe(false);
  });

  it("validates persisted campaign records", () => {
    expect(
      campaignSchema.safeParse({
        ...validCampaign,
        id: "campaign-1",
        createdBy: "user-1",
        createdAt: "2026-11-01T10:00:00Z",
        updatedBy: "user-1",
        updatedAt: "2026-11-01T10:00:00Z",
      }).success,
    ).toBe(true);
  });
});
