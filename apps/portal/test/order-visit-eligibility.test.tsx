import { cleanup, render, screen } from "@testing-library/preact";
import {
  serviceDefinitionSchema,
  type ServiceDefinition,
} from "@thecaringplace/open-pantry-contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  listServiceDefinitions: vi.fn(),
  getVisitEligibility: vi.fn(),
}));

vi.mock("../src/services/api.js", () => ({ listServiceDefinitions: api.listServiceDefinitions }));
vi.mock("../src/visits/api.js", () => ({ getVisitEligibility: api.getVisitEligibility }));

import { ClientServiceEligibility } from "../src/clients/ClientServiceEligibility.js";
import { OrderVisitEligibility } from "../src/orders/OrderVisitEligibility.js";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const occurredAt = "2026-03-31T12:00:00.000Z";
const services = [
  createService("service-1", "Food box", "category-1", true),
  createService("service-2", "Milk", "category-2", true),
  createService("service-3", "Inactive service", "category-3", false),
];

beforeEach(() => {
  api.listServiceDefinitions.mockResolvedValue(services);
  api.getVisitEligibility.mockResolvedValue({
    ineligibleCategories: [
      {
        categoryId: "category-1",
        categoryName: "Groceries",
        serviceNames: ["Food box"],
        times: 1,
        per: 1,
        periodUnit: "month",
        previousUses: 2,
      },
    ],
  });
});

describe("visit service eligibility", () => {
  it("shows a rollup with full service details in a focusable tooltip", async () => {
    const { container } = render(
      <OrderVisitEligibility clientId="client-1" occurredAt={occurredAt} />,
    );

    const indicator = await screen.findByRole("button", {
      name: "Visit eligibility: 1 of 2 active services eligible",
    });
    expect(indicator.textContent).toContain("1/2 eligible");
    expect(api.getVisitEligibility).toHaveBeenCalledWith({
      clientId: "client-1",
      occurredAt,
      serviceIds: ["service-1", "service-2"],
    });

    const tooltip = container.querySelector('[role="tooltip"]');
    expect(tooltip).toBeTruthy();
    expect(indicator.getAttribute("aria-describedby")).toBe(tooltip?.getAttribute("id"));
    expect(tooltip?.textContent).toContain("Food box");
    expect(tooltip?.textContent).toContain(
      "Frequency limit reached (1 use per 1 month; 2 already used).",
    );
    expect(tooltip?.textContent).toContain("Milk");
    expect(tooltip?.textContent).toContain("Eligible");
    expect(tooltip?.textContent).not.toContain("Inactive service");
  });

  it("keeps the existing client eligibility list backed by the shared check", async () => {
    render(<ClientServiceEligibility clientId="client-1" />);

    expect(await screen.findByText("Food box")).toBeTruthy();
    expect(screen.getByText("Service eligibility")).toBeTruthy();
    expect(
      screen.getByText("Frequency limit reached (1 use per 1 month; 2 already used)."),
    ).toBeTruthy();
    expect(screen.getByText("Milk")).toBeTruthy();
    expect(screen.queryByText("Inactive service")).toBeNull();
  });
});

function createService(
  id: string,
  name: string,
  categoryId: string,
  active: boolean,
): ServiceDefinition {
  return serviceDefinitionSchema.parse({
    id,
    name,
    categoryId,
    active,
    customFields: {},
    createdBy: null,
    createdAt: occurredAt,
    updatedBy: null,
    updatedAt: occurredAt,
  });
}
