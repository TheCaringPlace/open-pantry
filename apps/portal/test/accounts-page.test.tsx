import { cleanup, fireEvent, screen, waitFor } from "@testing-library/preact";
import { userSchema } from "@thecaringplace/open-pantry-contracts";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  listUsersPage: vi.fn(),
  getUser: vi.fn(),
  deleteUsers: vi.fn(),
}));

vi.mock("../src/accounts/api.js", () => ({
  listUsersPage: api.listUsersPage,
  getUser: api.getUser,
  deleteUsers: api.deleteUsers,
  displayRole: (role: string) => role.charAt(0).toUpperCase() + role.slice(1),
}));
vi.mock("../src/components/useAdvancedFilterFields.js", () => ({
  useAdvancedFilterFields: () => ({ fields: [] }),
}));

import { AccountsPage } from "../src/accounts/AccountsPage.js";
import { renderWithPortalAuth } from "./renderWithPortalAuth.js";

const createdAt = "2026-01-02T00:00:00.000Z";

function makeUser(id: string, name: string, email: string) {
  return userSchema.parse({
    id,
    createdAt,
    updatedAt: createdAt,
    name,
    email,
    status: "active",
    role: "user",
    customFields: {},
  });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AccountsPage table selection", () => {
  it("keeps the signed-in user unselectable and offers Manage for one selected user", async () => {
    api.listUsersPage.mockResolvedValue({
      items: [
        makeUser("user-1", "Alex King", "alex@example.com"),
        makeUser("user-2", "Riley Client", "riley@example.com"),
      ],
      cursor: null,
    });

    renderWithPortalAuth(<AccountsPage />, ["manageUsers"]);

    const selfCheckbox = await screen.findByRole("checkbox", { name: /Select Alex King/ });
    expect(selfCheckbox).toHaveProperty("disabled", true);

    const otherCheckbox = screen.getByRole("checkbox", { name: /Select Riley Client/ });
    fireEvent.click(screen.getByText("riley@example.com"));
    expect(otherCheckbox).toHaveProperty("checked", true);
    fireEvent.click(screen.getByText("Actions"));

    expect(screen.getByRole("link", { name: "Manage" }).getAttribute("href")).toBe(
      "/portal/users/user-2",
    );
    expect(screen.getByRole("button", { name: "Delete" })).toBeTruthy();
  });

  it("uses a delete-only menu for multiple users and preserves batch deletion", async () => {
    api.listUsersPage.mockResolvedValue({
      items: [
        makeUser("user-1", "Alex King", "alex@example.com"),
        makeUser("user-2", "Riley Client", "riley@example.com"),
        makeUser("user-3", "Jordan Person", "jordan@example.com"),
      ],
      cursor: null,
    });
    api.deleteUsers.mockResolvedValue(["user-2", "user-3"]);
    vi.spyOn(window, "confirm").mockReturnValue(true);

    renderWithPortalAuth(<AccountsPage />, ["manageUsers"]);

    await screen.findByRole("checkbox", { name: /Select Alex King/ });
    fireEvent.click(screen.getByText("riley@example.com"));
    fireEvent.click(screen.getByText("jordan@example.com"));
    fireEvent.click(screen.getByText("Actions"));

    expect(screen.queryByRole("link", { name: "Manage" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(api.deleteUsers).toHaveBeenCalled());
    expect(api.deleteUsers.mock.calls[0]?.[0]).toEqual(["user-2", "user-3"]);
    expect(await screen.findByText("2 users deleted.")).toBeTruthy();
  });
});
