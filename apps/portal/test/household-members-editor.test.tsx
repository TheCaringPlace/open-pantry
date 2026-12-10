import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { getBuiltinFieldDefinitions } from "@thecaringplace/open-pantry-contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HouseholdMembersEditor,
  type EditableHouseholdMember,
} from "../src/clients/PersonFieldEditors.js";

const fields = getBuiltinFieldDefinitions("household_member");

const member: EditableHouseholdMember = {
  name: "Jordan Example",
  dateOfBirth: null,
  gender: null,
  raceEthnicity: null,
  relation: null,
  active: true,
};

afterEach(cleanup);

describe("HouseholdMembersEditor", () => {
  it("shows the empty state and adds a household member", () => {
    const onChange = vi.fn();
    render(<HouseholdMembersEditor fields={fields} members={[]} onChange={onChange} />);

    expect(screen.getByText("No additional household members recorded.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add household member" }));

    expect(onChange).toHaveBeenCalledWith([
      {
        name: "",
        dateOfBirth: null,
        gender: null,
        raceEthnicity: null,
        relation: null,
        active: true,
      },
    ]);
  });

  it("edits member fields and removes the member", () => {
    const onChange = vi.fn();
    render(<HouseholdMembersEditor fields={fields} members={[member]} onChange={onChange} />);

    fireEvent.input(screen.getByLabelText("Name"), { target: { value: "Jamie Example" } });
    expect(onChange).toHaveBeenLastCalledWith([{ ...member, name: "Jamie Example" }]);

    fireEvent.input(screen.getByLabelText("Date of birth"), {
      target: { value: "2000-01-02" },
    });
    expect(onChange).toHaveBeenLastCalledWith([{ ...member, dateOfBirth: "2000-01-02" }]);

    fireEvent.change(screen.getByLabelText("Gender"), { target: { value: "female" } });
    expect(onChange).toHaveBeenLastCalledWith([{ ...member, gender: "female" }]);

    fireEvent.change(screen.getByLabelText("Race / ethnicity"), {
      target: { value: "asian" },
    });
    expect(onChange).toHaveBeenLastCalledWith([{ ...member, raceEthnicity: "asian" }]);

    fireEvent.change(screen.getByLabelText("Relation"), { target: { value: "Sibling" } });
    expect(onChange).toHaveBeenLastCalledWith([{ ...member, relation: "Sibling" }]);

    fireEvent.click(screen.getByRole("checkbox", { name: "Active for member 1" }));
    expect(onChange).toHaveBeenLastCalledWith([{ ...member, active: false }]);

    fireEvent.click(screen.getByRole("button", { name: "Remove household member 1" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });
});
