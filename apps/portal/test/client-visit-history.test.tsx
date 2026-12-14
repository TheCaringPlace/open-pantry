import { cleanup, render, screen } from "@testing-library/preact";
import type { VisitListItem } from "@thecaringplace/open-pantry-contracts";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ listVisits: vi.fn() }));

vi.mock("../src/visits/api.js", () => api);
vi.mock("../src/reports/ReportChart.js", () => ({
  ReportChart: ({ title }: { title: string }) => <figure>{title}</figure>,
}));

import { ClientVisitHistory } from "../src/clients/ClientVisitHistory.js";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ClientVisitHistory", () => {
  it("shows the visit total and service shares from completed visits only", async () => {
    api.listVisits.mockResolvedValue({
      items: [
        createVisit("visit-1", "completed", [
          administration("food", "Food", 3),
          administration("hygiene", "Hygiene kit", 1),
        ]),
        createVisit("visit-2", "cancelled", [administration("food", "Food", 8)]),
        createVisit("visit-3", "in_progress", [administration("other", "Other", 2)]),
      ],
      cursor: null,
    });

    render(<ClientVisitHistory clientId="client-1" />);

    expect(await screen.findByText("3 visits recorded")).toBeTruthy();
    expect(screen.getByText("Services received")).toBeTruthy();
    expect(screen.getByRole("row", { name: "Food 3 75.0%" })).toBeTruthy();
    expect(screen.getByRole("row", { name: "Hygiene kit 1 25.0%" })).toBeTruthy();
    expect(screen.queryByText("Other")).toBeNull();
  });
});

function createVisit(
  id: string,
  status: VisitListItem["status"],
  administrations: VisitListItem["administrations"],
): VisitListItem {
  return {
    id,
    occurredAt: "2026-01-01T12:00:00.000Z",
    performedByVolunteerId: null,
    status,
    legacyId: "",
    clientId: "client-1",
    administrations,
    clientSnapshot: null,
    customFields: {},
    createdBy: null,
    createdAt: "2026-01-01T12:00:00.000Z",
    updatedBy: null,
    updatedAt: "2026-01-01T12:00:00.000Z",
    clientName: "Client Example",
    performedByName: null,
  };
}

function administration(serviceId: string, serviceName: string, quantity: number) {
  return { serviceId, serviceName, quantity, comments: "", customFields: {} };
}
