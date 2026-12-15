import { cleanup, fireEvent, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { personSchema } from "@thecaringplace/open-pantry-contracts";
import { VolunteerPerformerField } from "../src/components/VolunteerPerformerField.js";
import { listPeopleByRolePage } from "../src/people/api.js";
import { renderWithPortalAuth } from "./renderWithPortalAuth.js";

vi.mock("../src/people/api.js", () => ({
  getPerson: vi.fn(),
  listPeopleByRolePage: vi.fn(),
}));

afterEach(cleanup);

describe("VolunteerPerformerField", () => {
  it("shows the assigned volunteer to users without operation access", () => {
    renderWithPortalAuth(
      <VolunteerPerformerField
        label="Performed by"
        onSelect={() => {}}
        selected={{ id: "volunteer-1", label: "Sam Example" }}
        unassignedLabel="Not assigned"
      />,
      [],
    );

    expect(screen.getByText("Sam Example")).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(listPeopleByRolePage).not.toHaveBeenCalled();
  });

  it("uses the volunteer picker for users with operation access", async () => {
    const volunteer = personSchema.parse({
      id: "volunteer-1",
      firstName: "Sam",
      middleName: "",
      lastName: "Example",
      email: "sam@example.org",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      roles: ["volunteer"],
    });
    const onSelect = vi.fn();
    vi.mocked(listPeopleByRolePage).mockResolvedValue({ items: [volunteer] });

    renderWithPortalAuth(
      <VolunteerPerformerField
        label="Performed by"
        onSelect={onSelect}
        selected={null}
        unassignedLabel="Not assigned"
      />,
      ["manageOperations"],
    );

    const picker = await screen.findByRole("combobox", { name: "Performed by" });
    await screen.findByRole("option", { name: /Sam/ });
    fireEvent.change(picker, { target: { value: volunteer.id } });

    expect(onSelect).toHaveBeenCalledWith(volunteer);
  });
});
