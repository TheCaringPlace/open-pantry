import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EntityPicker } from "../src/components/EntityPicker.js";

afterEach(cleanup);

describe("EntityPicker selected-item lookup", () => {
  it("loads and displays the selected item when it is outside the first page", async () => {
    const loadById = vi.fn(async (id: string) => ({ id, name: "Sam Example" }));

    render(
      <EntityPicker
        getId={(volunteer) => volunteer.id}
        getLabel={(volunteer) => volunteer.name}
        label="Volunteer"
        queryKey={["test-volunteers"]}
        loadById={loadById}
        loadPage={async () => ({ items: [{ id: "first-page", name: "First Page Volunteer" }] })}
        onSelect={() => {}}
        selected={{ id: "selected-outside-page", label: "selected-outside-page" }}
      />,
    );

    expect(await screen.findByRole("option", { name: "Sam Example" })).toBeTruthy();
    expect(loadById).toHaveBeenCalledWith("selected-outside-page");
  });

  it("uses the first-page item without making an extra lookup", async () => {
    const loadById = vi.fn(async (id: string) => ({ id, name: "Sam Example" }));

    render(
      <EntityPicker
        getId={(volunteer) => volunteer.id}
        getLabel={(volunteer) => volunteer.name}
        label="Volunteer"
        queryKey={["test-volunteers"]}
        loadById={loadById}
        loadPage={async () => ({ items: [{ id: "first-page", name: "First Page Volunteer" }] })}
        onSelect={() => {}}
        selected={{ id: "first-page", label: "first-page" }}
      />,
    );

    expect(await screen.findByRole("option", { name: "First Page Volunteer" })).toBeTruthy();
    expect(loadById).not.toHaveBeenCalled();
  });
});
