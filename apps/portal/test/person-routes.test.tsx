import { cleanup, fireEvent, screen } from "@testing-library/preact";
import { Router, Route } from "preact-router";
import { afterEach, describe, expect, it, vi } from "vitest";

const mockPersonForm = vi.hoisted(() =>
  vi.fn((props: { initialRole?: string; personId?: string }) => (
    <div data-testid="person-form">{props.initialRole ?? props.personId ?? "all roles"}</div>
  )),
);
const api = vi.hoisted(() => ({ getPerson: vi.fn() }));

vi.mock("../src/people/PersonFormPage.js", () => ({ default: mockPersonForm }));
vi.mock("../src/people/api.js", () => api);
vi.mock("../src/home/useRecentItem.js", () => ({ useRecentItem: vi.fn() }));
vi.mock("../src/components/EntityNotesAndFilesPanel.js", () => ({
  EntityNotesAndFilesPanel: () => <div>Person notes and files</div>,
}));

import { PersonCreateRoute, PersonDetailsRoute } from "../src/people/PersonRoutes.js";
import { renderWithPortalAuth } from "./renderWithPortalAuth.js";

const allPermissions = [
  "manageOperations",
  "manageUsers",
  "manageFundraising",
  "readContent",
  "writeContent",
] as const;
const emptyPermissions: never[] = [];

function personWithRoles(roles: string[]) {
  return {
    id: "person-1",
    roles,
    firstName: "Taylor",
    middleName: null,
    lastName: "Person",
    email: null,
    phone: null,
  };
}

afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
  vi.clearAllMocks();
});

describe("PersonCreateRoute", () => {
  it("opens the shared form directly instead of showing role-specific cards", () => {
    window.history.replaceState({}, "", "/portal/people/new");

    renderWithPortalAuth(<PersonCreateRoute />, [...allPermissions]);

    expect(screen.getByTestId("person-form").textContent).toBe("all roles");
    expect(screen.queryByText("Choose a person role")).toBeNull();
  });

  it("uses a permitted role query as a preselection in the shared form", () => {
    window.history.replaceState({}, "", "/portal/people/new?role=donor");

    renderWithPortalAuth(<PersonCreateRoute />, [...allPermissions]);

    expect(screen.getByTestId("person-form").textContent).toBe("donor");
  });

  it("rejects an invalid or unauthorized role query", () => {
    window.history.replaceState({}, "", "/portal/people/new?role=volunteer");

    renderWithPortalAuth(<PersonCreateRoute />, emptyPermissions);

    expect(screen.getByRole("alert").textContent).toContain("do not have permission");
    expect(screen.queryByTestId("person-form")).toBeNull();
  });
});

describe("PersonDetailsRoute", () => {
  it("shows a loading state while the person is being fetched", () => {
    api.getPerson.mockReturnValue(new Promise(() => {}));

    renderWithPortalAuth(<PersonDetailsRoute personId="person-1" />, [...allPermissions]);

    expect(screen.getByText("Loading person…")).toBeTruthy();
  });

  it("shows the API error when a person cannot be loaded", async () => {
    api.getPerson.mockRejectedValue(new Error("Unable to reach the server."));

    renderWithPortalAuth(<PersonDetailsRoute personId="person-1" />, [...allPermissions]);

    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Unable to reach the server.",
    );
  });

  it("prevents access when the person no longer has a role the user can manage", async () => {
    api.getPerson.mockResolvedValue(personWithRoles(["client"]));

    renderWithPortalAuth(<PersonDetailsRoute personId="person-1" />, emptyPermissions);

    expect(
      await screen.findByText("This person no longer has a role you can manage."),
    ).toBeTruthy();
  });

  it("shows a read-only person view to fundraising users", async () => {
    api.getPerson.mockResolvedValue(personWithRoles(["donor"]));

    renderWithPortalAuth(<PersonDetailsRoute personId="person-1" tab="notes-files" />, [
      "manageFundraising",
    ]);

    expect(await screen.findByText("donor")).toBeTruthy();
    expect(screen.getByText("Person notes and files")).toBeTruthy();
  });

  it("restores the read-only person tab on browser Back", async () => {
    api.getPerson.mockResolvedValue(personWithRoles(["donor"]));
    window.history.replaceState({}, "", "/portal/people/person-1");
    renderWithPortalAuth(
      <Router>
        <Route component={PersonDetailsRoute} path="/portal/people/:personId" />
        <Route
          component={PersonDetailsRoute}
          path="/portal/people/:personId/notes-files"
          tab="notes-files"
        />
      </Router>,
      ["manageFundraising"],
    );

    fireEvent.click(await screen.findByRole("tab", { name: "Notes & files" }));
    await screen.findByRole("tabpanel", { name: "Notes & files" });

    window.history.back();
    await screen.findByRole("tab", { name: "Details", selected: true });
    expect(screen.getByRole("tabpanel", { name: "Details" })).toBeTruthy();
  });

  it("opens the shared editable form for staff with write access", async () => {
    api.getPerson.mockResolvedValue(personWithRoles(["client"]));

    renderWithPortalAuth(<PersonDetailsRoute personId="person-1" />, [...allPermissions]);

    expect((await screen.findByTestId("person-form")).textContent).toBe("person-1");
  });
});
