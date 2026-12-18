import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdvancedFilters } from "../src/advanced-filters.js";
import { BirthdayField } from "../src/birthday-field.js";
import { toIsoDateTime, toLocalDateTimeInput } from "../src/date-time.js";
import { ActionMenu, MenuItemLink } from "../src/menu.js";

afterEach(cleanup);

describe("date-time input conversions", () => {
  it("converts between local input values and ISO timestamps", () => {
    expect(toIsoDateTime("2025-03-04T12:30")).toBe(new Date("2025-03-04T12:30").toISOString());
    expect(toIsoDateTime("")).toBe("");
    expect(toIsoDateTime("invalid")).toBe("invalid");

    const isoValue = "2025-03-04T12:30:00.000Z";
    const date = new Date(isoValue);
    const expectedLocalValue = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16);
    expect(toLocalDateTimeInput(isoValue)).toBe(expectedLocalValue);
    expect(toLocalDateTimeInput("")).toBe("");
    expect(toLocalDateTimeInput("invalid")).toBe("");
  });
});

describe("BirthdayField", () => {
  it("enables days for the selected month and reports the selected date", () => {
    const onChange = vi.fn();
    const { rerender } = render(<BirthdayField value="" onChange={onChange} />);

    const day = screen.getByRole<HTMLSelectElement>("combobox", { name: "Birthday day" });
    expect(day.disabled).toBe(true);

    fireEvent.change(screen.getByRole("combobox", { name: "Birthday month" }), {
      target: { value: "02" },
    });
    expect(onChange).toHaveBeenLastCalledWith("02-");

    rerender(<BirthdayField value="02-" onChange={onChange} />);
    expect(day.disabled).toBe(false);
    expect(day.options).toHaveLength(30);

    fireEvent.change(day, { target: { value: "29" } });
    expect(onChange).toHaveBeenLastCalledWith("02-29");
  });
});

describe("AdvancedFilters", () => {
  it("renders trailing controls after the filter button", () => {
    render(
      <AdvancedFilters
        searchControl={<input aria-label="Search" />}
        trailingControl={<select aria-label="Sort field" />}
        fields={[]}
        filters={[]}
        onApply={vi.fn()}
      />,
    );

    const filterButton = screen.getByRole("button", { name: "Filter" });
    const sortControl = screen.getByRole("combobox", { name: "Sort field" });
    expect(filterButton.parentElement?.lastElementChild).toBe(sortControl);
  });

  it("supports numeric and date comparisons with typed inputs", () => {
    const onApply = vi.fn();
    render(
      <AdvancedFilters
        searchControl={<input aria-label="Search" />}
        fields={[
          { key: "amount", label: "Amount", valueType: "number" },
          { key: "intakeDate", label: "Intake date", valueType: "date" },
        ]}
        filters={[]}
        onApply={onApply}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.click(screen.getByRole("button", { name: "Add filter" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Match" }), {
      target: { value: "greaterThanOrEqual" },
    });
    fireEvent.input(screen.getByRole("spinbutton", { name: "Value" }), {
      target: { value: "12.5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add filter" }));
    const dateField = screen.getAllByRole("combobox", { name: "Field" }).at(1);
    const dateMatch = screen.getAllByRole("combobox", { name: "Match" }).at(1);
    if (!dateField || !dateMatch) {
      throw new Error("Expected the second date filter to be rendered.");
    }
    fireEvent.change(dateField, {
      target: { value: "intakeDate" },
    });
    fireEvent.change(dateMatch, {
      target: { value: "lessThan" },
    });
    const dateValue = screen.getAllByLabelText("Value").at(1);
    if (!dateValue) {
      throw new Error("Expected the second date filter value to be rendered.");
    }
    fireEvent.input(dateValue, {
      target: { value: "2025-03-04" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

    expect(onApply).toHaveBeenLastCalledWith([
      { field: "amount", operator: "greaterThanOrEqual", value: "12.5", valueType: "number" },
      { field: "intakeDate", operator: "lessThan", value: "2025-03-04", valueType: "date" },
    ]);
  });

  it("creates an exact-match filter and applies it", () => {
    const onApply = vi.fn();
    render(
      <AdvancedFilters
        searchControl={<input aria-label="Search" />}
        fields={[
          { key: "lastName", label: "Last name" },
          {
            key: "status",
            label: "Status",
            options: [{ label: "Active", value: "active" }],
          },
        ]}
        filters={[]}
        onApply={onApply}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.click(screen.getByRole("button", { name: "Add filter" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Field" }), {
      target: { value: "status" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Value" }), {
      target: { value: "active" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

    expect(onApply).toHaveBeenCalledWith([
      { field: "status", operator: "equals", value: "active" },
    ]);
  });

  it("does not apply an empty filter value", () => {
    const onApply = vi.fn();
    render(
      <AdvancedFilters
        searchControl={<input aria-label="Search" />}
        fields={[{ key: "lastName", label: "Last name" }]}
        filters={[]}
        onApply={onApply}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.click(screen.getByRole("button", { name: "Add filter" }));

    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Apply filters" }).disabled).toBe(
      true,
    );
    expect(onApply).not.toHaveBeenCalled();
  });
});

describe("ActionMenu", () => {
  it("closes when a pointer interaction happens outside the menu", () => {
    render(
      <>
        <ActionMenu>
          <MenuItemLink href="/portal/people">People</MenuItemLink>
        </ActionMenu>
        <button type="button">Outside</button>
      </>,
    );

    const trigger = screen.getByText("Actions");
    const menu = trigger.closest("details");
    if (!menu) {
      throw new Error("Expected the menu disclosure to be rendered.");
    }
    fireEvent.click(trigger);
    expect(menu.open).toBe(true);

    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
    expect(menu.open).toBe(false);
  });

  it("stays open while focus moves inside and closes when focus leaves", () => {
    render(
      <>
        <ActionMenu>
          <MenuItemLink href="/portal/people">People</MenuItemLink>
        </ActionMenu>
        <button type="button">Outside</button>
      </>,
    );

    const trigger = screen.getByText("Actions");
    const menu = trigger.closest("details");
    if (!menu) {
      throw new Error("Expected the menu disclosure to be rendered.");
    }
    const menuItem = screen.getByRole("link", { name: "People" });
    const outside = screen.getByRole("button", { name: "Outside" });

    fireEvent.click(trigger);
    fireEvent.focusOut(trigger, { relatedTarget: menuItem });
    expect(menu.open).toBe(true);

    fireEvent.focusOut(menuItem, { relatedTarget: outside });
    expect(menu.open).toBe(false);
  });
});
