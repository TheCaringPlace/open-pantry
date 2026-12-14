import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listPeopleByRolePage } from "../src/people/api.js";
import { AdvancedFilters } from "../src/components/AdvancedFilters.js";

vi.mock("../src/people/api.js", () => ({
  getPerson: vi.fn(),
  listPeopleByRolePage: vi.fn(async () => ({ items: [] })),
}));

afterEach(cleanup);

describe("AdvancedFilters", () => {
  it.each([
    ["performedByVolunteerId", "Performed By"],
    ["personId", "Volunteer"],
  ])("loads volunteers for the %s filter", async (fieldKey, label) => {
    render(
      <AdvancedFilters
        searchControl={<input aria-label="Search visits" />}
        fields={[
          {
            key: fieldKey,
            label,
            referenceTarget: "people",
          },
        ]}
        filters={[{ field: fieldKey, operator: "equals", value: "" }]}
        onApply={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    await screen.findByRole("combobox", { name: label });

    await waitFor(() => {
      expect(listPeopleByRolePage).toHaveBeenCalledWith(
        { cursor: null, search: null },
        "volunteer",
      );
    });
  });
});
