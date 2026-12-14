import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  defaultIncomeBandSettings,
  type IncomeBandSettings,
} from "@thecaringplace/open-pantry-contracts";
import { getIncomeBandSettings, saveIncomeBandSettings } from "../src/income-bands/api.js";
import IncomeBandsPage from "../src/income-bands/IncomeBandsPage.js";
import { ToastProvider } from "../src/components/ToastProvider.js";

vi.mock("../src/income-bands/api.js", () => ({
  getIncomeBandSettings: vi.fn(),
  saveIncomeBandSettings: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.mocked(getIncomeBandSettings).mockResolvedValue(defaultIncomeBandSettings);
});

describe("IncomeBandsPage", () => {
  it("shows default settings and links to the HUD reference", async () => {
    render(<IncomeBandsPage />, { wrapper: ToastProvider });

    const hudLink = await screen.findByRole("link", { name: "HUD reference" });
    expect(hudLink.getAttribute("href")).toBe("https://www.huduser.gov/portal/datasets/il.html");
    const currencySelect = await screen.findByRole("combobox", { name: "Currency" });
    const maxHouseholdSize = screen.getByLabelText("Maximum household size");
    expect(currencySelect instanceof HTMLSelectElement && currencySelect.value).toBe("USD");
    expect(maxHouseholdSize instanceof HTMLInputElement && maxHouseholdSize.value).toBe("8");
    expect(screen.getAllByRole("columnheader").map((header) => header.textContent.trim())).toEqual([
      "Income limit category",
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
    ]);
    expect(
      screen.getByRole("columnheader", { name: "Income limit category" }).querySelector(".sr-only"),
    ).toBeTruthy();
  });

  it("saves user-entered currency, household size, and annual band limit", async () => {
    const saved: IncomeBandSettings = {
      currency: "CAD",
      maxHouseholdSize: 1,
      bands: [
        {
          id: "band-00000000-0000-4000-8000-000000000001",
          label: "Community band",
          annualIncomeLimits: [24_000],
        },
      ],
    };
    vi.mocked(saveIncomeBandSettings).mockResolvedValue(saved);
    vi.spyOn(globalThis.crypto, "randomUUID").mockReturnValue(
      "00000000-0000-4000-8000-000000000001",
    );
    render(<IncomeBandsPage />, { wrapper: ToastProvider });

    await screen.findByRole("button", { name: "Save" });
    fireEvent.change(screen.getByRole("combobox", { name: /Currency/ }), {
      target: { value: "CAD" },
    });
    fireEvent.input(screen.getByLabelText("Maximum household size"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Add category" }));
    fireEvent.input(screen.getByPlaceholderText("Category"), {
      target: { value: "Community band" },
    });
    fireEvent.input(screen.getByLabelText(/Community band, household size 1/), {
      target: { value: "24000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(saveIncomeBandSettings).toHaveBeenCalled());
    expect(await screen.findByText("Income bands saved.")).toBeTruthy();
  });

  it("reports load failures", async () => {
    vi.mocked(getIncomeBandSettings).mockRejectedValue(new Error("Settings unavailable"));
    render(<IncomeBandsPage />, { wrapper: ToastProvider });

    expect(await screen.findByText("Settings unavailable")).toBeTruthy();
  });
});
