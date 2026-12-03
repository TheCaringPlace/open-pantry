import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdvancedFilters } from "../src/advanced-filters.js";
import { BirthdayField } from "../src/birthday-field.js";

afterEach(cleanup);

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

    fireEvent.click(screen.getByRole("button", { name: "Advanced filters" }));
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

    fireEvent.click(screen.getByRole("button", { name: "Advanced filters" }));
    fireEvent.click(screen.getByRole("button", { name: "Add filter" }));

    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Apply filters" }).disabled).toBe(
      true,
    );
    expect(onApply).not.toHaveBeenCalled();
  });
});
