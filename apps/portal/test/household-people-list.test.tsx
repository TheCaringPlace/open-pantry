import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { listPeopleByRolePage } = vi.hoisted(() => ({
  listPeopleByRolePage: vi.fn(),
}));

vi.mock("../src/people/api.js", () => ({ listPeopleByRolePage }));
vi.mock("../src/components/AdvancedFilters.js", () => ({ AdvancedFilters: () => null }));
vi.mock("../src/components/useAdvancedFilterFields.js", () => ({
  useAdvancedFilterFields: () => ({ fields: [] }),
}));

import HouseholdPeopleList from "../src/clients/HouseholdPeopleList.js";

function client(id: string, householdId: string) {
  return {
    id,
    householdId,
    firstName: id,
    middleName: null,
    lastName: "Client",
    householdName: `Name for ${householdId}`,
    email: null,
    phone: null,
  };
}

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  listPeopleByRolePage.mockImplementation(async ({ cursor }: { cursor: string | null }) => {
    if (cursor === "cursor-two") {
      return { items: [client("Second page", "household-b")], cursor: "cursor-three" };
    }
    if (cursor === "cursor-three") {
      return { items: [client("Third page", "household-a")] };
    }
    return {
      items: [client("First client", "household-a"), client("Second client", "household-a")],
      cursor: "cursor-two",
    };
  });
});

describe("household people list", () => {
  it("lists household people with pagination", async () => {
    render(<HouseholdPeopleList householdId="household-a" />);

    expect(await screen.findByText(/First client Client/)).toBeTruthy();
    expect(screen.getByText(/Second client Client/)).toBeTruthy();
    expect(listPeopleByRolePage).toHaveBeenCalledWith(
      expect.objectContaining({ householdId: "household-a" }),
      "client",
    );

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(await screen.findByText(/Second page Client/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(await screen.findByText(/Third page Client/)).toBeTruthy();
  });
});
