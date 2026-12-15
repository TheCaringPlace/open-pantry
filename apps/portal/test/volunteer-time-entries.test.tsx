import { cleanup, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getTimeEntryTotal, listTimeEntries } = vi.hoisted(() => ({
  getTimeEntryTotal: vi.fn(),
  listTimeEntries: vi.fn(),
}));

vi.mock("../src/time-entries/api.js", () => ({ getTimeEntryTotal, listTimeEntries }));
vi.mock("../src/components/useAdvancedFilterFields.js", () => ({
  useAdvancedFilterFields: () => ({ fields: [] }),
}));

import { VolunteerTimeEntries } from "../src/volunteers/VolunteerTimeEntries.js";
import { renderWithPortalAuth } from "./renderWithPortalAuth.js";

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  getTimeEntryTotal.mockResolvedValue({ totalHours: 3.5 });
  listTimeEntries.mockResolvedValue({ items: [] });
});

describe("VolunteerTimeEntries", () => {
  it("shows the volunteer's total hours above the entries", async () => {
    renderWithPortalAuth(<VolunteerTimeEntries personId="volunteer-1" />);

    expect(await screen.findByText("3 hr 30 min")).toBeTruthy();
    expect(getTimeEntryTotal).toHaveBeenCalledWith("volunteer-1");
  });
});
