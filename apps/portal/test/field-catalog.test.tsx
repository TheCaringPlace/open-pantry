import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveForms } from "@thecaringplace/open-pantry-contracts";

const api = vi.hoisted(() => ({
  getFormsConfiguration: vi.fn(),
  saveFormsConfiguration: vi.fn(),
}));

vi.mock("../src/fields/api.js", () => api);
vi.mock("../src/home/useRecentItem.js", () => ({ useRecentItem: vi.fn() }));

import FieldCatalogPage from "../src/fields/FieldCatalogPage.js";
import { IncomeExpenseEditor } from "../src/clients/PersonFieldEditors.js";

describe("Field catalog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getFormsConfiguration.mockResolvedValue({ forms: [] });
    api.saveFormsConfiguration.mockImplementation(async (configuration) => configuration);
  });

  afterEach(cleanup);

  it("edits and saves income and expense categories in form configuration", async () => {
    render(<FieldCatalogPage />);

    const incomeCategories = await screen.findByRole("group", { name: "Income categories" });
    const expenseCategories = screen.getByRole("group", { name: "Expenses categories" });

    fireEvent.input(within(incomeCategories).getByRole("textbox", { name: "Option 1 label" }), {
      target: { value: "Wages" },
    });
    fireEvent.input(within(expenseCategories).getByRole("textbox", { name: "Option 1 label" }), {
      target: { value: "Rent" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(api.saveFormsConfiguration).toHaveBeenCalledTimes(1));
    const saved = api.saveFormsConfiguration.mock.calls[0]?.[0];
    expect(saved).toMatchObject({
      forms: [
        expect.objectContaining({
          entityType: "person",
          overrides: expect.arrayContaining([
            expect.objectContaining({
              key: "income",
              options: expect.arrayContaining([
                expect.objectContaining({ label: "Wages", value: "child_support" }),
              ]),
            }),
            expect.objectContaining({
              key: "expense",
              options: expect.arrayContaining([
                expect.objectContaining({ label: "Rent", value: "cable" }),
              ]),
            }),
          ]),
        }),
      ],
    });
  });

  it("keeps previously recorded categories visible after they are removed from configuration", () => {
    const expenseField = resolveForms({ forms: [] }).forms.person.fields.find(
      ({ key }) => key === "expense",
    );
    if (!expenseField) {
      throw new Error("The built-in expense field should exist.");
    }
    const onChange = vi.fn();
    render(
      <IncomeExpenseEditor
        entries={[{ label: "retired_category", amount: 25 }]}
        field={expenseField}
        onChange={onChange}
      />,
    );

    const legacyAmount = screen.getByRole<HTMLInputElement>("spinbutton", {
      name: "Previously recorded retired_category amount",
    });
    expect(legacyAmount.value).toBe("25");
    fireEvent.input(legacyAmount, { target: { value: "30" } });

    expect(onChange).toHaveBeenCalledWith([{ label: "retired_category", amount: 30 }]);
  });
});
