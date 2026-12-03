import { describe, expect, it } from "vitest";
import {
  signTimeTrackerToken,
  verifyTimeTrackerToken,
} from "../src/time-tracking/tracker-token.js";

describe("time tracker tokens", () => {
  it("verifies purpose-specific claims and rejects a different expected purpose", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const token = signTimeTrackerToken({ purpose: "setup", facilityId: "facility-1" }, 60, now);

    expect(verifyTimeTrackerToken(token, "setup", now)).toMatchObject({
      purpose: "setup",
      facilityId: "facility-1",
      exp: Math.floor(now.getTime() / 1000) + 60,
    });
    expect(verifyTimeTrackerToken(token, "tracker", now)).toBeNull();
  });

  it("rejects expired tokens", () => {
    const issuedAt = new Date("2026-01-01T00:00:00.000Z");
    const token = signTimeTrackerToken(
      { purpose: "tracker", facilityId: "facility-1" },
      60,
      issuedAt,
    );

    expect(
      verifyTimeTrackerToken(token, "tracker", new Date("2026-01-01T00:01:00.000Z")),
    ).toBeNull();
  });

  it("preserves volunteer-session action claims", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const token = signTimeTrackerToken(
      {
        purpose: "volunteer-session",
        facilityId: "facility-1",
        volunteerId: "volunteer-1",
        action: "clock-out",
        entryId: "entry-1",
      },
      60,
      now,
    );

    expect(verifyTimeTrackerToken(token, "volunteer-session", now)).toMatchObject({
      purpose: "volunteer-session",
      facilityId: "facility-1",
      volunteerId: "volunteer-1",
      action: "clock-out",
      entryId: "entry-1",
    });
  });
});
