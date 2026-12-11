import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  listPeoplePage: vi.fn(),
  listPeopleByRolePage: vi.fn(),
  getPerson: vi.fn(),
}));

vi.mock("../src/people/api.js", () => api);
vi.mock("../src/components/useAdvancedFilterFields.js", () => ({
  useAdvancedFilterFields: () => ({ fields: [] }),
}));

import PeoplePage from "../src/people/PeoplePage.js";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PeoplePage loading errors", () => {
  it("does not show an empty state for a failed request and retries the list", async () => {
    api.listPeoplePage
      .mockRejectedValueOnce(
        new Error("Couldn't connect to Open Pantry. Check your connection and try again."),
      )
      .mockResolvedValueOnce({ items: [], cursor: null });

    render(
      <PeoplePage
        canManageOperations={false}
        canManageFundraising={false}
        canWriteContent={false}
      />,
    );

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Couldn't connect to Open Pantry. Check your connection and try again.",
    );
    expect(screen.queryByText("No people found.")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("No people found.")).toBeTruthy();
    await waitFor(() => expect(api.listPeoplePage).toHaveBeenCalledTimes(2));
  });

  it("disables search, sort, and role controls together during a filtered request", async () => {
    api.listPeoplePage
      .mockResolvedValueOnce({ items: [], cursor: null })
      .mockImplementation(() => new Promise(() => {}));

    render(<PeoplePage canManageOperations canManageFundraising={false} canWriteContent={false} />);

    const search = await screen.findByRole("searchbox", { name: "Search people" });
    const roleFilter = screen.getByRole("combobox", { name: "Filter by role" });
    const sortField = screen.getByRole("combobox", { name: "Sort field" });

    fireEvent.input(search, { target: { value: "Avery" } });

    expect(search.hasAttribute("disabled")).toBe(false);

    await waitFor(() => expect(api.listPeoplePage).toHaveBeenCalledTimes(2));

    expect(search.hasAttribute("disabled")).toBe(true);
    expect(roleFilter.hasAttribute("disabled")).toBe(true);
    expect(roleFilter.className).toContain("disabled:opacity-60");
    expect(sortField.closest("fieldset")?.hasAttribute("disabled")).toBe(true);
  });
});
