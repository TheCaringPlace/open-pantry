import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ usePagedData: vi.fn() }));

vi.mock("../src/components/usePagedData.js", () => ({ usePagedData: mocks.usePagedData }));
vi.mock("../src/auth/PortalAuthContext.js", () => ({
  usePortalAuth: () => ({ user: { id: "staff-1" } }),
}));

import MyOrdersPage from "../src/orders/MyOrdersPage.js";

afterEach(cleanup);

describe("MyOrdersPage", () => {
  beforeEach(() => {
    mocks.usePagedData.mockReturnValue({
      error: undefined,
      hasNext: false,
      hasPrevious: false,
      items: [
        {
          id: "visit-1",
          clientId: "client-1",
          clientName: "Client One",
          facilityName: "North",
          occurredAt: "2026-03-31T12:00:00.000Z",
          status: "in_progress",
        },
      ],
      loading: false,
      next: vi.fn(),
      page: 1,
      previous: vi.fn(),
    });
  });

  it("resumes an in-progress order from its visit path", () => {
    render(<MyOrdersPage />);

    expect(screen.getByRole("link", { name: "Client One" }).getAttribute("href")).toBe(
      "/portal/orders/visit-1?stage=gather",
    );
  });
});
