import { cleanup, render, screen } from "@testing-library/preact";
import { visitSchema } from "@thecaringplace/open-pantry-contracts";
import { afterEach, describe, expect, it } from "vitest";
import { PreviousVisitSummary } from "../src/orders/PreviousVisitSummary.js";

afterEach(cleanup);

const timestamp = "2026-03-31T12:00:00.000Z";

function renderSummary(clientSnapshot: object | null, administrations: unknown[] = []) {
  const visit = visitSchema.parse({
    id: "visit-1",
    createdBy: null,
    createdAt: timestamp,
    updatedBy: null,
    updatedAt: timestamp,
    occurredAt: timestamp,
    status: "completed",
    performedByVolunteerId: null,
    legacyId: "",
    clientId: "client-1",
    administrations,
    clientSnapshot,
    customFields: {},
  });

  render(<PreviousVisitSummary visit={visit} />);
}

describe("PreviousVisitSummary", () => {
  it("summarizes household and intake details from the previous visit", () => {
    renderSummary(
      {
        facilityId: null,
        income: [{ label: "Employment income", amount: 1250.25 }],
        expense: [
          { label: "Rent", amount: 800 },
          { label: "Utilities", amount: 100 },
        ],
        referralSource: "Family member",
        presentingNeed: "food",
        intakeDate: null,
        foodStampStatus: "pending",
        documentation: ["photoId", "signature"],
        incomeBand: { id: "band-1", label: "Under 100%" },
        householdMembers: [
          {
            name: "Jamie Client",
            dateOfBirth: null,
            gender: null,
            raceEthnicity: null,
            relation: "Child / stepchild",
            active: true,
            memberId: null,
          },
        ],
      },
      [
        { serviceId: "service-1", serviceName: "Food pantry", quantity: 1, customFields: {} },
        { serviceId: "service-2", serviceName: "Produce box", quantity: 2, customFields: {} },
      ],
    );

    expect(screen.getByRole("region", { name: "Previous visit summary" })).toBeTruthy();
    expect(screen.getByText("2 people · Jamie Client")).toBeTruthy();
    expect(screen.getByText("$1,250.25")).toBeTruthy();
    expect(screen.getByText("$900.00")).toBeTruthy();
    expect(screen.queryByText("Presenting need")).toBeNull();
    expect(screen.queryByText("Referral source")).toBeNull();
    expect(screen.queryByText("Food", { exact: true })).toBeNull();
    expect(screen.queryByText("Family member")).toBeNull();
    expect(screen.getByText("Pending")).toBeTruthy();
    expect(screen.queryByText("Under 100%")).toBeNull();
    expect(screen.getByText("Photo ID").parentElement?.textContent).toContain("Provided");
    expect(screen.getByText("Proof of Address").parentElement?.textContent).toContain(
      "Not provided",
    );
    expect(screen.getByText("Signature").parentElement?.textContent).toContain("Provided");
    expect(screen.getByText("Food pantry")).toBeTruthy();
    expect(screen.getByText("Produce box × 2")).toBeTruthy();
    expect(screen.getByText("Client details captured at that visit")).toBeTruthy();
  });

  it("explains when the previous visit has no saved client details", () => {
    renderSummary(null, [
      { serviceId: "service-1", serviceName: "Food pantry", quantity: 1, customFields: {} },
    ]);

    expect(screen.getByText("No client details were saved with this visit.")).toBeTruthy();
    expect(screen.getByText("Food pantry")).toBeTruthy();
  });
});
