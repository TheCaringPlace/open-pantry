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

  it("reorders and removes configurable options", async () => {
    render(<FieldCatalogPage />);

    const categories = await screen.findByRole("group", { name: "Income categories" });
    expect(
      within(categories).getByRole<HTMLInputElement>("textbox", { name: "Option 1 label" }).value,
    ).toBe("Child support");

    fireEvent.click(within(categories).getByRole("button", { name: "Move option 1 down" }));
    expect(
      within(categories).getByRole<HTMLInputElement>("textbox", { name: "Option 1 label" }).value,
    ).toBe("Employment income");
    fireEvent.click(within(categories).getByRole("button", { name: "Move option 2 up" }));
    expect(
      within(categories).getByRole<HTMLInputElement>("textbox", { name: "Option 1 label" }).value,
    ).toBe("Child support");

    fireEvent.click(within(categories).getByRole("button", { name: "Remove option 1" }));
    expect(within(categories).queryByRole("textbox", { name: "Option 17 label" })).toBeNull();
    expect(within(categories).getByRole("textbox", { name: "Option 16 label" })).toBeTruthy();
  });

  it("validates custom field inputs and adds a text field", async () => {
    render(<FieldCatalogPage />);

    await screen.findByRole("group", { name: "Income categories" });
    const form = screen.getByRole("button", { name: "Add field" }).closest("form");
    if (!(form instanceof HTMLFormElement)) {
      throw new Error("The custom field form should exist.");
    }

    const key = within(form).getByLabelText("Field key");
    const label = within(form).getByLabelText("Label");
    const submit = () => fireEvent.submit(form);

    fireEvent.input(key, { target: { value: "Invalid-key" } });
    fireEvent.input(label, { target: { value: "Preferred name" } });
    submit();
    expect(screen.getByRole("alert").textContent).toContain(
      "Use a key starting with a lowercase letter",
    );

    fireEvent.input(key, { target: { value: "income" } });
    submit();
    expect(screen.getByRole("alert").textContent).toBe(
      "A field with this key already exists for this record type.",
    );

    fireEvent.input(key, { target: { value: "preferred_name" } });
    fireEvent.input(label, { target: { value: "" } });
    submit();
    expect(screen.getByRole("alert").textContent).toBe(
      "Enter a label and valid options before adding the field.",
    );

    fireEvent.input(label, { target: { value: "Preferred name" } });
    fireEvent.change(within(form).getByLabelText("Field type"), {
      target: { value: "select" },
    });
    submit();
    expect(screen.getByRole("alert").textContent).toBe("Select fields need at least one option.");

    fireEvent.change(within(form).getByLabelText("Field type"), {
      target: { value: "text" },
    });
    fireEvent.input(label, { target: { value: "Preferred name" } });
    submit();

    expect(await screen.findByText("preferred_name")).toBeTruthy();
    expect(screen.getByDisplayValue("Preferred name")).toBeTruthy();
  });
});
