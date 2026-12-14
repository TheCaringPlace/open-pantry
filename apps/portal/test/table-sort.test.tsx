import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TableSortControl } from "../src/components/TableSort.js";

afterEach(cleanup);

describe("TableSortControl", () => {
  it("sets sort order using accessible icon buttons", () => {
    const onChange = vi.fn();
    const sorting = { sortBy: "name", sortDirection: "asc" as const, sortType: "text" as const };

    render(
      <TableSortControl
        fields={[{ key: "name", label: "Name" }]}
        sorting={sorting}
        onChange={onChange}
      />,
    );

    const sortControls = screen.getByRole("group", { name: "Sort controls" });
    expect(sortControls.contains(screen.getByRole("combobox", { name: "Sort field" }))).toBe(true);
    expect(sortControls.contains(screen.getByRole("button", { name: "Sort ascending" }))).toBe(
      true,
    );
    expect(
      screen.getByRole("button", { name: "Sort ascending" }).getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Sort descending" }));

    expect(onChange).toHaveBeenCalledWith({ ...sorting, sortDirection: "desc" });
  });

  it("disables sort controls while results are loading", () => {
    const { container } = render(
      <TableSortControl
        fields={[{ key: "name", label: "Name" }]}
        sorting={{ sortBy: "name", sortDirection: "asc", sortType: "text" }}
        onChange={vi.fn()}
        disabled
      />,
    );

    expect(container.querySelector("fieldset")?.disabled).toBe(true);
    expect(container.querySelector("fieldset")?.className).toContain("opacity-60");
  });
});
