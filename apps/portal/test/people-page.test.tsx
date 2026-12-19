import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  listPeoplePage: vi.fn(),
  listPeopleByRolePage: vi.fn(),
  getPerson: vi.fn(),
  deletePerson: vi.fn(),
}));

vi.mock("../src/people/api.js", () => api);
vi.mock("../src/components/useAdvancedFilterFields.js", () => ({
  useAdvancedFilterFields: () => ({ fields: [] }),
}));

import PeoplePage from "../src/people/PeoplePage.js";
import { renderWithPortalAuth } from "./renderWithPortalAuth.js";

afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/people");
  vi.clearAllMocks();
});

describe("PeoplePage loading errors", () => {
  it("does not show an empty state for a failed request and retries the list", async () => {
    api.listPeoplePage
      .mockRejectedValueOnce(
        new Error("Couldn't connect to Open Pantry. Check your connection and try again."),
      )
      .mockResolvedValueOnce({ items: [], cursor: null });

    renderWithPortalAuth(<PeoplePage />);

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

    renderWithPortalAuth(<PeoplePage />, ["manageOperations"]);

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

  it("shows a single selected person's management, quick actions, and delete menu", async () => {
    window.history.replaceState({}, "", "/people?role=client");
    api.listPeoplePage.mockResolvedValue({
      items: [
        {
          id: "person-1",
          firstName: "Casey",
          middleName: null,
          lastName: "Rivera",
          roles: ["client", "volunteer", "donor"],
          email: "casey@example.test",
          phone: "555-0100",
          updatedAt: "2026-01-02T00:00:00.000Z",
        },
      ],
      cursor: null,
    });

    renderWithPortalAuth(<PeoplePage />, ["writeContent", "manageUsers", "manageFundraising"]);

    const checkbox = await screen.findByRole("checkbox", { name: "Select Casey Rivera" });
    const email = screen.getByText("casey@example.test");
    fireEvent.click(email);
    expect(checkbox).toHaveProperty("checked", true);

    const personLink = screen.getByRole("link", { name: "Casey Rivera" });
    personLink.addEventListener("click", (event) => event.preventDefault(), { once: true });
    fireEvent.click(personLink);
    expect(checkbox).toHaveProperty("checked", true);

    fireEvent.click(email);
    expect(checkbox).toHaveProperty("checked", false);
    fireEvent.click(email);
    fireEvent.click(screen.getByText("Actions"));

    const actionsDetails = screen.getByText("Actions").parentElement;
    if (!actionsDetails) {
      throw new Error("Actions menu container was not found.");
    }
    expect(within(actionsDetails).getByRole("link", { name: "Manage" }).getAttribute("href")).toBe(
      "/people/person-1",
    );
    expect(screen.getByRole("link", { name: "Start Order" }).getAttribute("href")).toBe(
      "/orders/new?clientId=person-1",
    );
    expect(screen.getByRole("link", { name: "Create Visit" }).getAttribute("href")).toBe(
      "/people/person-1/visits/new",
    );
    expect(screen.getByRole("link", { name: "Log Time" }).getAttribute("href")).toBe(
      "/time-entries/new?personId=person-1",
    );
    expect(screen.getByRole("link", { name: "Log Donation" }).getAttribute("href")).toBe(
      "/fundraising/donations/new?personId=person-1",
    );
    expect(screen.getByRole("button", { name: "Delete" })).toBeTruthy();
  });

  it("offers only delete for multiple selected people", async () => {
    api.listPeoplePage.mockResolvedValue({
      items: [
        {
          id: "person-1",
          firstName: "Casey",
          middleName: null,
          lastName: "Rivera",
          roles: ["client"],
          email: "casey@example.test",
          phone: "555-0100",
          updatedAt: "2026-01-02T00:00:00.000Z",
        },
        {
          id: "person-2",
          firstName: "Jordan",
          middleName: null,
          lastName: "Lee",
          roles: ["donor"],
          email: "jordan@example.test",
          phone: "555-0101",
          updatedAt: "2026-01-02T00:00:00.000Z",
        },
      ],
      cursor: null,
    });
    api.deletePerson.mockResolvedValue(undefined);
    vi.spyOn(window, "confirm").mockReturnValue(true);

    renderWithPortalAuth(<PeoplePage />, ["manageOperations"]);

    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Casey Rivera" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Jordan Lee" }));
    fireEvent.click(screen.getByText("Actions"));

    const actionsDetails = screen.getByText("Actions").parentElement;
    if (!actionsDetails) {
      throw new Error("Actions menu container was not found.");
    }
    expect(within(actionsDetails).queryByRole("link", { name: "Manage" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Start Order" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(api.deletePerson).toHaveBeenCalledTimes(2));
    expect(window.confirm).toHaveBeenCalledWith(
      "Permanently delete 2 people? This cannot be undone.",
    );
    expect(await screen.findByText("2 people deleted.")).toBeTruthy();
  });
});
