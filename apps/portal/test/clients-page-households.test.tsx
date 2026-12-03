import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { listClientsPage } = vi.hoisted(() => ({
  listClientsPage: vi.fn(),
}));

vi.mock("../src/clients/api.js", () => ({ listClientsPage }));
vi.mock("../src/components/AdvancedFilters.js", () => ({ AdvancedFilters: () => null }));
vi.mock("../src/components/useAdvancedFilterFields.js", () => ({
  useAdvancedFilterFields: () => ({ fields: [] }),
}));

import ClientsPage from "../src/clients/ClientsPage.js";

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
  listClientsPage.mockImplementation(async ({ cursor }: { cursor: string | null }) => {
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

describe("ClientsPage household labels", () => {
  it("renders household names returned with each paginated client", async () => {
    render(<ClientsPage />);

    expect(await screen.findAllByText("Name for household-a")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(await screen.findByText("Name for household-b")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(await screen.findByText("Name for household-a")).toBeTruthy();
  });
});
