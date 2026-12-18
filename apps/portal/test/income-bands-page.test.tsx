import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  defaultIncomeBandSettings,
  type IncomeBandSettings,
} from "@thecaringplace/open-pantry-contracts";
import {
  getHudRegions,
  getHudSyncStatus,
  getIncomeBandSettings,
  previewHudIncomeBands,
  saveIncomeBandSettings,
} from "../src/income-bands/api.js";
import IncomeBandsPage from "../src/income-bands/IncomeBandsPage.js";
import { ToastProvider } from "../src/components/ToastProvider.js";

vi.mock("../src/income-bands/api.js", () => ({
  getIncomeBandSettings: vi.fn(),
  saveIncomeBandSettings: vi.fn(),
  getHudSyncStatus: vi.fn(),
  getHudRegions: vi.fn(),
  previewHudIncomeBands: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getHudSyncStatus).mockResolvedValue({ enabled: false });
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
    expect(await screen.findByText(/HUD sync requires a HUD API token/)).toBeTruthy();
    expect(screen.getByText("No income bands are configured.")).toBeTruthy();
    expect(getHudRegions).not.toHaveBeenCalled();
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

  it("loads HUD limits into the editable form and persists them only when saved", async () => {
    const savedRegion = { id: "3906199999", name: "Hamilton County", state: "OH" };
    const region = { id: "3902599999", name: "Clermont County", state: "OH" };
    const saved = { ...defaultIncomeBandSettings, hudRegion: savedRegion };
    const imported = {
      ...saved,
      hudRegion: region,
      bands: [
        {
          id: "low-income",
          label: "Low Income",
          annualIncomeLimits: Array<number>(8).fill(50_000),
        },
      ],
    };
    const edited = {
      ...imported,
      bands: imported.bands.map((band) => ({
        ...band,
        annualIncomeLimits: [51_000, ...band.annualIncomeLimits.slice(1)],
      })),
    };
    vi.mocked(getIncomeBandSettings).mockResolvedValueOnce(saved).mockResolvedValue(edited);
    vi.mocked(getHudSyncStatus).mockResolvedValue({ enabled: true });
    vi.mocked(getHudRegions).mockImplementation(async (scope) =>
      scope === "states" ? [{ id: "OH", name: "Ohio" }] : [savedRegion, region],
    );
    vi.mocked(previewHudIncomeBands).mockResolvedValue({ year: 2026, settings: imported });
    vi.mocked(saveIncomeBandSettings).mockResolvedValue(edited);
    render(<IncomeBandsPage />, { wrapper: ToastProvider });

    await screen.findByRole("option", { name: region.name });
    const regionSelect = screen.getByRole<HTMLSelectElement>("combobox", { name: "HUD region" });
    expect(regionSelect.value).toBe(savedRegion.id);
    fireEvent.change(regionSelect, { target: { value: region.id } });
    fireEvent.click(screen.getByRole("button", { name: "Load HUD limits" }));
    expect(await screen.findByText(/Loaded FY 2026 HUD limits for Clermont County/)).toBeTruthy();
    expect(vi.mocked(previewHudIncomeBands).mock.calls[0]?.[0]).toEqual(region);
    const limit = screen.getByRole<HTMLInputElement>("spinbutton", {
      name: /Low Income, household size 1/,
    });
    expect(limit.value).toBe("50000");
    fireEvent.input(limit, { target: { value: "51000" } });
    expect(saveIncomeBandSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(vi.mocked(saveIncomeBandSettings).mock.calls[0]?.[0]).toEqual(edited),
    );
  });
});
