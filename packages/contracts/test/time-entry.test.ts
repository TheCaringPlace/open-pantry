import { describe, expect, it } from "vitest";
import { timeEntryListQuerySchema } from "../src/time-entry.js";

describe("time-entry list query", () => {
  it("accepts a volunteer filter alongside pagination parameters", () => {
    expect(
      timeEntryListQuerySchema.parse({ cursor: null, search: null, volunteerId: "volunteer-123" }),
    ).toEqual({ cursor: null, search: null, volunteerId: "volunteer-123" });
  });

  it("keeps the volunteer filter optional for the global time-entry list", () => {
    expect(timeEntryListQuerySchema.parse({ cursor: null, search: null })).toEqual({
      cursor: null,
      search: null,
    });
  });
});
