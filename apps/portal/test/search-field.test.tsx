import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SearchField } from "../src/components/SearchField.js";

afterEach(cleanup);

describe("SearchField", () => {
  it("reports changes from its labeled search input", () => {
    const onSearchChange = vi.fn();

    render(<SearchField label="clients" onSearchChange={onSearchChange} search="" />);
    fireEvent.input(screen.getByRole("searchbox", { name: "Search clients" }), {
      target: { value: "Avery" },
    });

    expect(onSearchChange).toHaveBeenCalledWith("Avery");
  });
});
