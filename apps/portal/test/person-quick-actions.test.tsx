import { QueryClient, QueryClientProvider } from "@tanstack/preact-query";
import { personSchema } from "@thecaringplace/open-pantry-contracts";
import { MenuItemLink } from "@thecaringplace/open-pantry-ui";
import { cleanup, fireEvent, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  updatePerson: vi.fn(),
  listTimeEntries: vi.fn(),
  listVisits: vi.fn(),
  listDonationsPage: vi.fn(),
}));

vi.mock("../src/people/api.js", () => ({ updatePerson: api.updatePerson }));
vi.mock("../src/time-entries/api.js", () => ({ listTimeEntries: api.listTimeEntries }));
vi.mock("../src/visits/api.js", () => ({ listVisits: api.listVisits }));
vi.mock("../src/donations/api.js", () => ({ listDonationsPage: api.listDonationsPage }));

import { renderWithPortalAuth } from "./renderWithPortalAuth.js";
import { PersonRoleControl } from "../src/people/PersonRoleControl.js";
import { PersonQuickActions } from "../src/people/PersonQuickActions.js";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Person profile actions menu", () => {
  it("includes quick actions and Add role inside the menu", () => {
    api.listVisits.mockResolvedValue({ items: [] });
    const person = personSchema.parse({
      id: "person-1",
      firstName: "Riley",
      lastName: "Client",
      roles: ["client"],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    renderWithPortalAuth(
      <QueryClientProvider client={queryClient}>
        <PersonRoleControl
          person={person}
          onPersonUpdated={() => {}}
          actions={
            <>
              <PersonQuickActions
                personId={person.id}
                roles={person.roles}
                canStartOrder
                canCreateVisit
                canLogTime={false}
                canLogDonation={false}
                presentation="menu"
              />
              <MenuItemLink href="/portal/users/new?personId=person-1">
                Create user account
              </MenuItemLink>
            </>
          }
        />
      </QueryClientProvider>,
      ["writeContent", "manageOperations"],
    );

    const addRoleButton = screen.getByRole("button", { name: "Add role" });
    expect(addRoleButton.closest("details")?.open).toBe(false);
    fireEvent.click(screen.getByText("Actions"));

    expect(screen.getByRole("link", { name: "Start Order" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Create Visit" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Create user account" }).getAttribute("href")).toBe(
      "/portal/users/new?personId=person-1",
    );
    expect(addRoleButton.closest("details")?.open).toBe(true);
    expect(screen.queryByRole("button", { name: "Volunteer" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Add role" }));
    expect(screen.getByRole("button", { name: "Volunteer" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Donor" })).toBeTruthy();
  });
});
