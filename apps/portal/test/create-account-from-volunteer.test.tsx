import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  createUser: vi.fn(),
  getPerson: vi.fn(),
  associateUserWithPerson: vi.fn(),
}));

vi.mock("../src/accounts/api.js", () => ({ createUser: api.createUser }));
vi.mock("../src/people/api.js", () => ({
  getPerson: api.getPerson,
  associateUserWithPerson: api.associateUserWithPerson,
}));
vi.mock("../src/auth/PortalAuthContext.js", () => ({
  usePortalAuth: () => ({
    hasPermission: (permission: string) => permission === "manageOperations",
  }),
}));
vi.mock("../src/accounts/AccountProfileFields.js", () => ({
  AccountProfileFields: ({ profile }: { profile: { name: string; email: string } }) => (
    <>
      <input aria-label="User name" value={profile.name} readOnly />
      <input aria-label="User email" value={profile.email} readOnly />
    </>
  ),
}));
vi.mock("../src/components/VolunteerPicker.js", () => ({
  VolunteerPicker: ({ selected }: { selected: { label: string } | null }) => (
    <output data-testid="selected-volunteer">{selected?.label ?? "No volunteer selected"}</output>
  ),
  volunteerSelection: (person: { id: string; firstName: string; lastName: string }) => ({
    id: person.id,
    label: `${person.firstName} ${person.lastName}`,
  }),
}));

import { CreateAccountPage } from "../src/accounts/CreateAccountPage.js";

const volunteer = {
  id: "person-1",
  roles: ["volunteer"],
  userId: null,
  firstName: "Taylor",
  middleName: null,
  lastName: "Person",
  email: "taylor@example.com",
};

afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
  vi.clearAllMocks();
});

describe("CreateAccountPage from a volunteer", () => {
  it("prefills the user and links the new account to the volunteer", async () => {
    window.history.replaceState({}, "", "/portal/users/new?personId=person-1");
    api.getPerson.mockResolvedValue(volunteer);
    api.createUser.mockResolvedValue({ id: "user-1" });
    api.associateUserWithPerson.mockResolvedValue(volunteer);

    render(<CreateAccountPage />);

    expect(await screen.findByDisplayValue("Taylor Person")).toBeTruthy();
    expect(screen.getByDisplayValue("taylor@example.com")).toBeTruthy();
    expect(screen.getByTestId("selected-volunteer").textContent).toBe("Taylor Person");

    const form = screen.getByRole("button", { name: "Create user" }).closest("form");
    if (!form) {
      throw new Error("Create user form was not rendered.");
    }
    fireEvent.submit(form);

    await waitFor(() => {
      expect(api.createUser).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Taylor Person", email: "taylor@example.com" }),
      );
      expect(api.associateUserWithPerson).toHaveBeenCalledWith("user-1", "person-1");
    });
  });
});
