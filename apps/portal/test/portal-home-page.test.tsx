import { cleanup, fireEvent, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  searchPeople: vi.fn(),
  getRecentItems: vi.fn(),
}));

vi.mock("../src/people/api.js", () => ({ searchPeople: api.searchPeople }));
vi.mock("../src/home/recent-items-api.js", () => ({ getRecentItems: api.getRecentItems }));

import PortalHomePage from "../src/home/PortalHomePage.js";
import { renderWithPortalAuth } from "./renderWithPortalAuth.js";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PortalHomePage people search actions", () => {
  it("shows person actions in a menu without a delete action", async () => {
    api.getRecentItems.mockResolvedValue({ items: [] });
    api.searchPeople.mockResolvedValue({
      people: [{ id: "person-1", name: "Casey Rivera", roles: ["client"] }],
      cursor: null,
      hasMore: false,
    });

    renderWithPortalAuth(<PortalHomePage />, ["writeContent"]);

    fireEvent.input(screen.getByRole("searchbox", { name: "Person" }), {
      target: { value: "Casey" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await screen.findByText("Casey Rivera");

    const menuTrigger = screen.getByText("Actions");
    expect(menuTrigger.closest("details")?.open).toBe(false);
    fireEvent.click(menuTrigger);
    expect(menuTrigger.closest("details")?.open).toBe(true);

    expect(screen.getByRole("link", { name: "Manage person" }).getAttribute("href")).toBe(
      "/portal/people/person-1",
    );
    expect(screen.getByRole("link", { name: "Start Order" }).getAttribute("href")).toBe(
      "/portal/orders/new?clientId=person-1",
    );
    expect(screen.getByRole("link", { name: "Create Visit" }).getAttribute("href")).toBe(
      "/portal/people/person-1/visits/new",
    );
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });
});
