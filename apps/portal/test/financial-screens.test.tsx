import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getFinancialBudgets: vi.fn(),
  getFinancialCategories: vi.fn(),
  getFinancialOverview: vi.fn(),
  saveFinancialBudget: vi.fn(),
  deleteFinancialBudget: vi.fn(),
  setCurrentFinancialBudget: vi.fn(),
  setFinancialFiscalYearStartMonth: vi.fn(),
  saveFinancialCategories: vi.fn(),
  getFinancialSummaries: vi.fn(),
  importFinancialSummaries: vi.fn(),
}));

vi.mock("../src/reports/api.js", () => api);

import FinancialBudgetsPage from "../src/financials/FinancialBudgetsPage.js";
import { ToastProvider } from "../src/components/ToastProvider.js";
import FinancialCategoriesPage from "../src/financials/FinancialCategoriesPage.js";
import FinancialOverviewPage from "../src/financials/FinancialOverviewPage.js";
import FinancialSummariesPage from "../src/financials/FinancialSummariesPage.js";

const categories = {
  categories: [
    {
      type: "income" as const,
      category: "donations",
      active: true,
      names: [
        { name: "Community", active: true },
        { name: "Legacy grant", active: false },
      ],
    },
  ],
};

const budgets = {
  currentYear: 2026,
  fiscalYearStartMonth: 1,
  budgets: [
    {
      year: 2024,
      items: [{ type: "income" as const, category: "donations", name: "Legacy grant", value: 250 }],
    },
    {
      year: 2026,
      items: [{ type: "income" as const, category: "donations", name: "Community", value: 500 }],
    },
  ],
};

describe("Financial screens", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getFinancialCategories.mockResolvedValue(categories);
    api.getFinancialBudgets.mockResolvedValue(budgets);
    api.getFinancialOverview.mockResolvedValue({
      currentYear: 2026,
      fiscalYearStartMonth: 1,
      periodStart: "2026-01",
      periodEnd: "2026-12",
      asOf: "2026-03",
      items: [
        {
          type: "income",
          category: "donations",
          name: "Community",
          budget: 500,
          actual: 120,
        },
        {
          type: "expense",
          category: "food",
          name: "Groceries",
          budget: 300,
          actual: 200,
        },
      ],
    });
    api.saveFinancialCategories.mockImplementation(async (value) => value);
    api.saveFinancialBudget.mockResolvedValue(budgets);
    api.deleteFinancialBudget.mockResolvedValue({
      currentYear: 2026,
      budgets: [budgets.budgets[1]],
    });
    api.setCurrentFinancialBudget.mockResolvedValue({ ...budgets, currentYear: 2024 });
    api.setFinancialFiscalYearStartMonth.mockResolvedValue({
      ...budgets,
      currentYear: 2027,
      fiscalYearStartMonth: 7,
      budgets: [...budgets.budgets, { year: 2027, items: [] }],
    });
    api.getFinancialSummaries.mockImplementation(async ({ year, type }) => [
      { year, month: "01", type, category: "donations", name: "Community", value: 40 },
    ]);
    api.importFinancialSummaries.mockResolvedValue({ imported: 1 });
  });

  afterEach(() => {
    cleanup();
  });

  it("shows only income and expense totals with cards linking to financial subpages", async () => {
    render(<FinancialOverviewPage />);

    expect(await screen.findByRole("heading", { name: "Financials overview" })).toBeTruthy();
    expect(screen.getByText("$500.00")).toBeTruthy();
    expect(screen.getByText("$120.00")).toBeTruthy();
    expect(screen.getByText("$300.00")).toBeTruthy();
    expect(screen.getByText("$200.00")).toBeTruthy();
    expect(screen.queryByText("Community")).toBeNull();
    expect(screen.queryByText("Groceries")).toBeNull();
    expect(screen.getByRole("link", { name: /Annual budgets/ }).getAttribute("href")).toBe(
      "/portal/financials/budget",
    );
    expect(screen.getByRole("link", { name: /Income and expenses/ }).getAttribute("href")).toBe(
      "/portal/financials/summaries",
    );
    expect(screen.getByRole("link", { name: /Financial settings/ }).getAttribute("href")).toBe(
      "/portal/financials/settings",
    );
  });

  it("shows categories as collapsed accordions that expand to edit names", async () => {
    const { container } = render(<FinancialCategoriesPage />, { wrapper: ToastProvider });

    await screen.findByText(/donations/);
    const accordion = container.querySelector("details");
    expect(accordion?.open).toBe(false);
    fireEvent.click(accordion?.querySelector("summary") ?? document.body);
    expect(accordion?.open).toBe(true);

    expect((await screen.findByRole<HTMLInputElement>("textbox", { name: "Category" })).value).toBe(
      "donations",
    );
    expect(screen.getAllByRole<HTMLInputElement>("textbox").map((input) => input.value)).toContain(
      "Community",
    );
  });

  it("confirms a categories and names save in the shared toast", async () => {
    render(<FinancialCategoriesPage />, { wrapper: ToastProvider });

    fireEvent.click(await screen.findByRole("button", { name: "Save categories and names" }));

    const confirmation = await screen.findByText("Financial categories and names saved.");
    expect(confirmation.closest('output[aria-live="polite"]')).toBeTruthy();
  });

  it("saves the fiscal year start from financial settings and keeps prior data", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<FinancialCategoriesPage />, { wrapper: ToastProvider });

    const fiscalMonth = await screen.findByRole<HTMLSelectElement>("combobox", {
      name: "Fiscal year starts in",
    });
    expect(fiscalMonth.value).toBe("1");
    fireEvent.change(fiscalMonth, { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Save fiscal year setting" }));

    expect(confirm).toHaveBeenCalledWith(
      "Change the fiscal year to start in July? Existing budgets and imported records will be retained. The current budget year may change.",
    );
    await waitFor(() =>
      expect(api.setFinancialFiscalYearStartMonth).toHaveBeenCalledWith(7, expect.anything()),
    );
    expect(fiscalMonth.value).toBe("7");
    const confirmation = await screen.findByText(/2027 is the current budget year/);
    expect(confirmation.closest('output[aria-live="polite"]')).toBeTruthy();
  });

  it("shows inactive definitions in a historic budget, not the current budget", async () => {
    render(<FinancialBudgetsPage />, { wrapper: ToastProvider });

    expect(await screen.findByRole("heading", { name: "Annual budgets" })).toBeTruthy();
    expect(
      screen.getByRole<HTMLInputElement>("spinbutton", {
        name: "donations Community annual value",
      }).value,
    ).toBe("500");
    expect(
      screen.queryByRole("spinbutton", { name: "donations Legacy grant annual value" }),
    ).toBeNull();

    fireEvent.change(screen.getByLabelText("Budget year"), { target: { value: "2024" } });

    expect(
      (
        await screen.findByRole<HTMLInputElement>("spinbutton", {
          name: "donations Legacy grant annual value",
        })
      ).value,
    ).toBe("250");
  });

  it("keeps opening another year outside the budget form and the danger zone last", async () => {
    const { container } = render(<FinancialBudgetsPage />, { wrapper: ToastProvider });

    const newBudgetYear = await screen.findByLabelText("New budget year");
    const savedBudgetYear = screen.getByLabelText("Budget year");
    expect(newBudgetYear.closest("form")).toBeNull();
    const yearControls = screen.getByRole("heading", { name: "Budget Year" }).closest("section");
    expect(yearControls?.contains(newBudgetYear)).toBe(true);
    expect(yearControls?.contains(savedBudgetYear)).toBe(true);
    expect(yearControls?.nextElementSibling?.querySelector("form")).toBeTruthy();

    const page = container.firstElementChild;
    const dangerZone = container.querySelector('[aria-labelledby="danger-zone-heading"]');
    expect(page?.lastElementChild).toBe(dangerZone);
  });

  it("organizes budgets into income and expense columns with category subtotals", async () => {
    render(<FinancialBudgetsPage />, { wrapper: ToastProvider });

    expect(await screen.findByRole("heading", { name: "Income" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Expenses" })).toBeTruthy();
    expect(screen.getByText("donations")).toBeTruthy();
    expect(screen.getByText("Total $500.00")).toBeTruthy();
    expect(screen.getByText("$500.00")).toBeTruthy();
  });

  it("accepts and saves annual budget amounts with two decimal places", async () => {
    render(<FinancialBudgetsPage />, { wrapper: ToastProvider });

    const amount = await screen.findByRole<HTMLInputElement>("spinbutton", {
      name: "donations Community annual value",
    });
    expect(amount.getAttribute("step")).toBe("0.01");
    fireEvent.input(amount, { target: { value: "512.34" } });
    fireEvent.click(screen.getByRole("button", { name: "Save 2026 budget" }));

    await waitFor(() =>
      expect(api.saveFinancialBudget).toHaveBeenCalledWith(
        expect.objectContaining({
          year: 2026,
          items: expect.arrayContaining([
            expect.objectContaining({
              type: "income",
              category: "donations",
              name: "Community",
              value: 512.34,
            }),
          ]),
        }),
        expect.anything(),
      ),
    );
  });

  it("deletes a non-current budget without deleting its imported records", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<FinancialBudgetsPage />, { wrapper: ToastProvider });
    await screen.findByRole("heading", { name: "Annual budgets" });
    fireEvent.change(screen.getByLabelText("Budget year"), { target: { value: "2024" } });
    fireEvent.click(await screen.findByRole("button", { name: "Delete 2024 budget" }));

    expect(confirm).toHaveBeenCalledWith(
      "Delete the 2024 budget? Imported income and expense records for 2024 will be kept.",
    );
    await waitFor(() =>
      expect(api.deleteFinancialBudget).toHaveBeenCalledWith(2024, expect.anything()),
    );
    expect(await screen.findByRole("button", { name: "Delete 2026 budget" })).toBeTruthy();
  });

  it("loads both income and expense records for the selected year", async () => {
    render(<FinancialSummariesPage />);

    const panel = await screen.findByRole("tabpanel", { name: "View" });
    expect(api.getFinancialSummaries).toHaveBeenCalledWith({ year: 2026, type: "income" });
    expect(api.getFinancialSummaries).toHaveBeenCalledWith({ year: 2026, type: "expense" });

    fireEvent.input(within(panel).getByLabelText("Year"), { target: { value: "2024" } });

    await waitFor(() =>
      expect(api.getFinancialSummaries).toHaveBeenCalledWith({ year: 2024, type: "income" }),
    );
    expect(api.getFinancialSummaries).toHaveBeenCalledWith({ year: 2024, type: "expense" });
  });

  it("filters saved records by year, month, and type", async () => {
    render(<FinancialSummariesPage />);
    const panel = await screen.findByRole("tabpanel", { name: "View" });
    const view = within(panel);
    await waitFor(() => expect(panel.querySelectorAll("tbody tr")).toHaveLength(2));

    fireEvent.change(view.getByLabelText("Month"), { target: { value: "02" } });
    expect(await screen.findByText("No records match the selected filters.")).toBeTruthy();

    fireEvent.change(view.getByLabelText("Month"), { target: { value: "all" } });
    fireEvent.change(view.getByLabelText("Type"), { target: { value: "expense" } });
    await waitFor(() => expect(panel.querySelectorAll("tbody tr")).toHaveLength(1));
    expect(panel.querySelector("tbody")?.textContent).toContain("expense");
    expect(panel.querySelector("tbody")?.textContent).not.toContain("income");

    fireEvent.input(view.getByLabelText("Year"), { target: { value: "2024" } });
    await waitFor(() =>
      expect(api.getFinancialSummaries).toHaveBeenCalledWith({ year: 2024, type: "expense" }),
    );
    await waitFor(() => expect(panel.querySelectorAll("tbody tr")).toHaveLength(1));
  });

  it("includes annual records in the All months filter", async () => {
    api.getFinancialSummaries.mockImplementation(async ({ year, type }) => [
      { year, month: "01", type, category: "donations", name: "Monthly record", value: 40 },
      { year, month: "00", type, category: "donations", name: "Annual record", value: 400 },
    ]);
    render(<FinancialSummariesPage />);
    const panel = await screen.findByRole("tabpanel", { name: "View" });
    const view = within(panel);

    await waitFor(() => expect(panel.querySelectorAll("tbody tr")).toHaveLength(4));
    expect(panel.querySelector("tbody")?.textContent).toContain("Monthly record");
    expect(panel.querySelector("tbody")?.textContent).toContain("Annual record");

    fireEvent.change(view.getByLabelText("Month"), { target: { value: "01" } });
    await waitFor(() => expect(panel.querySelectorAll("tbody tr")).toHaveLength(2));
    expect(panel.querySelector("tbody")?.textContent).toContain("Monthly record");
    expect(panel.querySelector("tbody")?.textContent).not.toContain("Annual record");
  });

  it("keeps the View year independent from the Edit year", async () => {
    render(<FinancialSummariesPage />);
    fireEvent.click(await screen.findByRole("tab", { name: "Edit" }));
    const edit = within(screen.getByRole("tabpanel", { name: "Edit" }));
    fireEvent.input(edit.getByLabelText<HTMLInputElement>("Year"), {
      target: { value: "2024" },
    });

    await waitFor(() =>
      expect(api.getFinancialSummaries).toHaveBeenCalledWith({ year: 2024, type: "income" }),
    );
    fireEvent.click(screen.getByRole("tab", { name: "View" }));

    expect(
      within(screen.getByRole("tabpanel", { name: "View" })).getByLabelText<HTMLInputElement>(
        "Year",
      ).value,
    ).toBe("2026");
  });

  it("shows budget-style grouped amounts and saves the selected month", async () => {
    render(<FinancialSummariesPage />);
    fireEvent.click(await screen.findByRole("tab", { name: "Edit" }));
    const edit = within(screen.getByRole("tabpanel", { name: "Edit" }));

    const month = edit.getByLabelText<HTMLSelectElement>("Period");
    fireEvent.change(month, { target: { value: "01" } });
    const amount = await screen.findByRole<HTMLInputElement>("textbox", {
      name: "Income donations Community amount",
    });
    expect(amount.value).toBe("40");
    fireEvent.input(amount, { target: { value: "125.40" } });
    fireEvent.click(screen.getByRole("button", { name: "Save January" }));

    await waitFor(() =>
      expect(api.importFinancialSummaries).toHaveBeenCalledWith(
        [
          {
            year: 2026,
            month: "01",
            type: "income",
            category: "donations",
            name: "Community",
            value: 125.4,
          },
        ],
        expect.anything(),
      ),
    );
  });

  it("saves annual actuals using month 00", async () => {
    render(<FinancialSummariesPage />);
    fireEvent.click(await screen.findByRole("tab", { name: "Edit" }));
    const edit = within(screen.getByRole("tabpanel", { name: "Edit" }));

    fireEvent.change(edit.getByLabelText("Period"), { target: { value: "00" } });
    const amount = await edit.findByRole<HTMLInputElement>("textbox", {
      name: "Income donations Community amount",
    });
    fireEvent.input(amount, { target: { value: "800" } });
    fireEvent.click(screen.getByRole("button", { name: "Save All year" }));

    await waitFor(() =>
      expect(api.importFinancialSummaries).toHaveBeenCalledWith(
        [
          {
            year: 2026,
            month: "00",
            type: "income",
            category: "donations",
            name: "Community",
            value: 800,
          },
        ],
        expect.anything(),
      ),
    );
  });

  it("blocks amounts with more than two decimal places", async () => {
    render(<FinancialSummariesPage />);
    fireEvent.click(await screen.findByRole("tab", { name: "Edit" }));
    const edit = within(screen.getByRole("tabpanel", { name: "Edit" }));

    fireEvent.change(edit.getByLabelText("Period"), { target: { value: "01" } });
    const amount = await edit.findByRole<HTMLInputElement>("textbox", {
      name: "Income donations Community amount",
    });
    fireEvent.input(amount, { target: { value: "3.456" } });
    fireEvent.click(screen.getByRole("button", { name: "Save January" }));

    expect((await screen.findByRole("alert")).textContent).toContain("two decimal places");
    expect(amount.classList.contains("border-rose-400")).toBe(true);
    expect(api.importFinancialSummaries).not.toHaveBeenCalled();
  });

  it("does not treat clearing an amount as a deletion", async () => {
    render(<FinancialSummariesPage />);
    fireEvent.click(await screen.findByRole("tab", { name: "Edit" }));
    const edit = within(screen.getByRole("tabpanel", { name: "Edit" }));

    fireEvent.change(edit.getByLabelText("Period"), { target: { value: "01" } });
    const amount = await edit.findByRole<HTMLInputElement>("textbox", {
      name: "Income donations Community amount",
    });
    fireEvent.input(amount, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save January" }));

    expect((await screen.findByRole("alert")).textContent).toContain("at least one amount");
    expect(api.importFinancialSummaries).not.toHaveBeenCalled();
  });

  it("lets users map unrecognized CSV values to financial definitions before importing", async () => {
    const category = categories.categories.at(0);
    if (!category) {
      throw new Error("Expected at least one financial category fixture.");
    }
    api.getFinancialCategories.mockResolvedValue({
      categories: [
        {
          ...category,
          names: [...category.names, { name: "Communities", active: true }],
        },
      ],
    });
    render(<FinancialSummariesPage />);
    fireEvent.click(await screen.findByRole("tab", { name: "Import" }));
    const upload = within(screen.getByRole("tabpanel", { name: "Import" }));
    const file = new File(["unused"], "monthly.csv", { type: "text/csv" });
    Object.defineProperty(file, "text", {
      value: () =>
        Promise.resolve(
          "2026,01,income,donations,Community,100\n2026,01,income,donations,Communit,50",
        ),
    });

    fireEvent.change(upload.getByLabelText("Choose financial records CSV file"), {
      target: { files: [file] },
    });

    expect(
      await screen.findByRole("heading", { name: "Map unrecognized category/name values" }),
    ).toBeTruthy();
    const mapping = upload.getByRole<HTMLSelectElement>("combobox", {
      name: "Map donations / Communit",
    });
    expect(mapping.options[1]?.textContent).toBe("donations / Community");
    expect(mapping.options[2]?.textContent).toBe("donations / Communities");
    const importButton = upload.getByRole("button", { name: "Import 1 row" });
    expect(importButton.hasAttribute("disabled")).toBe(true);

    fireEvent.change(mapping, {
      target: {
        value: JSON.stringify({ type: "income", category: "donations", name: "Community" }),
      },
    });
    expect(upload.getByRole("button", { name: "Import 2 rows" }).hasAttribute("disabled")).toBe(
      false,
    );
    fireEvent.click(upload.getByRole("button", { name: "Import 2 rows" }));

    await waitFor(() =>
      expect(api.importFinancialSummaries).toHaveBeenCalledWith(
        [
          {
            year: 2026,
            month: "01",
            type: "income",
            category: "donations",
            name: "Community",
            value: 100,
          },
          {
            year: 2026,
            month: "01",
            type: "income",
            category: "donations",
            name: "Community",
            value: 50,
          },
        ],
        expect.anything(),
      ),
    );
  });

  it("imports structured CSV rows after the preview passes validation", async () => {
    render(<FinancialSummariesPage />);
    fireEvent.click(await screen.findByRole("tab", { name: "Import" }));
    const upload = within(screen.getByRole("tabpanel", { name: "Import" }));
    const file = new File(["unused"], "monthly.csv", { type: "text/csv" });
    Object.defineProperty(file, "text", {
      value: () => Promise.resolve("2025,01,INCOME,DONATIONS,community,100.25"),
    });

    fireEvent.change(upload.getByLabelText("Choose financial records CSV file"), {
      target: { files: [file] },
    });
    fireEvent.click(await upload.findByRole("button", { name: "Import 1 row" }));

    await waitFor(() =>
      expect(api.importFinancialSummaries).toHaveBeenCalledWith(
        [
          {
            year: 2025,
            month: "01",
            type: "income",
            category: "donations",
            name: "Community",
            value: 100.25,
          },
        ],
        expect.anything(),
      ),
    );
  });
});
