import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { personSchema } from "@thecaringplace/open-pantry-contracts";
import { VolunteerPerformerField } from "../src/components/VolunteerPerformerField.js";

afterEach(cleanup);

describe("VolunteerPerformerField", () => {
  it("shows the assigned volunteer to users without operation access", () => {
    render(
      <VolunteerPerformerField
        canManageOperations={false}
        label="Performed by"
        queryKey={["test-volunteers"]}
        loadById={async () => {
          throw new Error("The readonly field should not load volunteers.");
        }}
        loadPage={async () => ({ items: [] })}
        onSelect={() => {}}
        selected={{ id: "volunteer-1", label: "Sam Example" }}
        unassignedLabel="Not assigned"
      />,
    );

    expect(screen.getByText("Sam Example")).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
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

    render(
      <VolunteerPerformerField
        canManageOperations={true}
        label="Performed by"
        queryKey={["test-volunteers"]}
        loadById={async (id) => ({ ...volunteer, id })}
        loadPage={async () => ({ items: [volunteer] })}
        onSelect={onSelect}
        selected={null}
        unassignedLabel="Not assigned"
      />,
    );

    const picker = await screen.findByRole("combobox", { name: "Performed by" });
    await screen.findByRole("option", { name: /Sam/ });
    fireEvent.change(picker, { target: { value: volunteer.id } });

    expect(onSelect).toHaveBeenCalledWith(volunteer);
  });
});
