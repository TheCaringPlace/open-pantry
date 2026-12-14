import { describe, expect, it } from "vitest";
import { roundTimeEntryDuration, timeEntryListQuerySchema } from "../src/time-entry.js";

describe("time-entry list query", () => {
  it("accepts a volunteer filter alongside pagination parameters", () => {
    expect(
      timeEntryListQuerySchema.parse({ cursor: null, search: null, personId: "volunteer-123" }),
    ).toEqual({ cursor: null, search: null, personId: "volunteer-123" });
  });

  it("keeps the volunteer filter optional for the global time-entry list", () => {
    expect(timeEntryListQuerySchema.parse({ cursor: null, search: null })).toEqual({
      cursor: null,
      search: null,
    });
  });
});

describe("time-entry duration rounding", () => {
  it("rounds down before five minutes and up from five minutes after each quarter hour", () => {
    const clockedInAt = "2026-12-01T10:00:00.000Z";

    expect(roundTimeEntryDuration(clockedInAt, "2026-12-01T12:04:00.000Z")).toBe(2);
    expect(roundTimeEntryDuration(clockedInAt, "2026-12-01T12:05:00.000Z")).toBe(2.25);
    expect(roundTimeEntryDuration(clockedInAt, "2026-12-01T12:14:00.000Z")).toBe(2.25);
  });

  it("returns zero for open or negative-duration entries", () => {
    expect(roundTimeEntryDuration("2026-12-01T10:00:00.000Z", null)).toBe(0);
    expect(roundTimeEntryDuration("2026-12-01T10:00:00.000Z", "2026-12-01T09:00:00.000Z")).toBe(0);
  });
});
