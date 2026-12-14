import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  createCampaign: vi.fn(),
  deleteCampaign: vi.fn(),
  getCampaign: vi.fn(),
  route: vi.fn(),
  updateCampaign: vi.fn(),
}));

vi.mock("../src/campaigns/api.js", () => ({
  createCampaign: api.createCampaign,
  deleteCampaign: api.deleteCampaign,
  getCampaign: api.getCampaign,
  updateCampaign: api.updateCampaign,
}));
vi.mock("../src/components/AuditMetadata.js", () => ({ AuditMetadata: () => null }));
vi.mock("../src/donations/DonationsPage.js", () => ({ default: () => null }));
vi.mock("../src/notes/EntityNotesPanel.js", () => ({ EntityNotesPanel: () => null }));
vi.mock("preact-router", () => ({ route: api.route }));
vi.mock("../src/home/useRecentItem.js", () => ({ useRecentItem: vi.fn() }));

import CampaignFormPage from "../src/campaigns/CampaignFormPage.js";
import { ToastProvider } from "../src/components/ToastProvider.js";

describe("CampaignFormPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.createCampaign.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("creates a campaign when optional dates are left blank", async () => {
    render(<CampaignFormPage />, { wrapper: ToastProvider });

    fireEvent.input(screen.getByRole("textbox", { name: "Name" }), {
      target: { value: "Winter fundraiser" },
    });
    fireEvent.input(screen.getByRole("spinbutton", { name: "Target" }), {
      target: { value: "100" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Add campaign" }));

    await waitFor(() => {
      expect(api.createCampaign).toHaveBeenCalledWith({
        name: "Winter fundraiser",
        description: "",
        startDate: null,
        endDate: null,
        target: 100,
      });
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("loads and updates an existing campaign", async () => {
    api.getCampaign.mockResolvedValue({
      id: "campaign-1",
      name: "Existing fundraiser",
      description: "Current description",
      startDate: null,
      endDate: null,
      target: 200,
      createdBy: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedBy: null,
      updatedAt: "2026-01-01T00:00:00.000Z",
      customFields: {},
    });
    api.updateCampaign.mockResolvedValue(undefined);
    render(<CampaignFormPage campaignId="campaign-1" />, { wrapper: ToastProvider });

    fireEvent.click(await screen.findByRole("tab", { name: "Donations" }));
    fireEvent.click(screen.getByRole("tab", { name: "Campaign details" }));
    fireEvent.input(screen.getByRole("textbox", { name: "Name" }), {
      target: { value: "Updated fundraiser" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.updateCampaign).toHaveBeenCalledWith(
        "campaign-1",
        expect.objectContaining({ name: "Updated fundraiser", startDate: null, endDate: null }),
      );
    });
    expect(await screen.findByText("Campaign saved.")).toBeTruthy();
  });

  it("deletes an existing campaign after confirmation", async () => {
    api.getCampaign.mockResolvedValue({
      id: "campaign-1",
      name: "Existing fundraiser",
      description: "",
      startDate: null,
      endDate: null,
      target: 200,
      createdBy: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedBy: null,
      updatedAt: "2026-01-01T00:00:00.000Z",
      customFields: {},
    });
    api.deleteCampaign.mockResolvedValue(undefined);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<CampaignFormPage campaignId="campaign-1" />, { wrapper: ToastProvider });

    fireEvent.click(await screen.findByRole("button", { name: "Delete campaign" }));

    await waitFor(() => expect(api.deleteCampaign.mock.calls[0]?.[0]).toBe("campaign-1"));
    expect(await screen.findByText("Campaign deleted.")).toBeTruthy();
    expect(window.confirm).toHaveBeenCalledWith(
      "Delete Existing fundraiser? This cannot be undone.",
    );
  });
});
