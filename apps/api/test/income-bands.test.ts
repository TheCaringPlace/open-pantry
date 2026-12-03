import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  annualPovertyGuideline,
  defaultIncomeBandSettings,
  findIncomeBand,
  incomeBandSettingsSchema,
} from "@thecaringplace/open-pantry-contracts";

void describe("household-size income bands", () => {
  const settings = {
    ...defaultIncomeBandSettings,
    bands: [
      { id: "under-100", label: "Under 100%", minPercent: 0, maxPercent: 100 },
      { id: "100-185", label: "100–185%", minPercent: 100, maxPercent: 185 },
      { id: "over-185", label: "Over 185%", minPercent: 185, maxPercent: null },
    ],
  };

  it("uses the selected household size's 2026 guideline and scales above size 8", () => {
    assert.equal(annualPovertyGuideline(1, settings), 15_960);
    assert.equal(annualPovertyGuideline(4, settings), 33_000);
    assert.equal(annualPovertyGuideline(10, settings), 67_080);
  });

  it("classifies the same monthly income differently by household size", () => {
    assert.deepEqual(findIncomeBand(2_750, 4, settings), {
      id: "100-185",
      label: "100–185%",
    });
    assert.deepEqual(findIncomeBand(2_750, 1, settings), {
      id: "over-185",
      label: "Over 185%",
    });
  });

  it("uses inclusive minimums and exclusive maximums", () => {
    assert.deepEqual(findIncomeBand(1_330, 1, settings), {
      id: "100-185",
      label: "100–185%",
    });
    assert.deepEqual(findIncomeBand(1_329.99, 1, settings), {
      id: "under-100",
      label: "Under 100%",
    });
  });

  it("rejects overlapping percentage bands", () => {
    assert.equal(
      incomeBandSettingsSchema.safeParse({
        ...settings,
        bands: [
          { id: "first", label: "First", minPercent: 0, maxPercent: 100 },
          { id: "second", label: "Second", minPercent: 99, maxPercent: null },
        ],
      }).success,
      false,
    );
  });
});
