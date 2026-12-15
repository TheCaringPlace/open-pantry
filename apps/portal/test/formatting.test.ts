import { describe, expect, it } from "vitest";
import { createCurrencyFormatter } from "../src/shared/currency.js";
import {
  formatActor,
  formatDate,
  formatLocalDate,
  formatLoggedTime,
  formatTimestamp,
  formatUtcDate,
  formatVisitStatus,
  toLocalDateInput,
} from "../src/shared/formatting.js";

describe("shared formatting utilities", () => {
  it("creates currency formatters with shared locale and fraction options", () => {
    expect(createCurrencyFormatter("USD").format(1234.5)).toBe(
      new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(1234.5),
    );
    expect(
      createCurrencyFormatter("USD", "en-US", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      }).format(1234.5),
    ).toBe("$1,234.5");
  });

  it("formats dates using the requested locale options", () => {
    const value = "2025-03-04T15:30:00.000Z";

    expect(formatDate(value)).toBe(new Date(value).toLocaleDateString());
    expect(formatDate(value, { dateStyle: "short" })).toBe(
      new Intl.DateTimeFormat(undefined, { dateStyle: "short" }).format(new Date(value)),
    );
  });

  it("formats local and UTC calendar dates without shifting days", () => {
    const value = "2025-03-04";

    expect(formatLocalDate(value)).toBe(new Date(`${value}T00:00:00`).toLocaleDateString());
    expect(formatUtcDate(value)).toBe(
      new Date(`${value}T00:00:00Z`).toLocaleDateString(undefined, {
        dateStyle: "medium",
        timeZone: "UTC",
      }),
    );
  });

  it("formats local date input values through the shared date-time helper", () => {
    expect(toLocalDateInput(new Date(2025, 2, 4, 15, 30))).toBe("2025-03-04");
  });

  it("formats timestamps and audit actors", () => {
    const timestamp = "2025-03-04T15:30:00.000Z";
    const names = { userId: "Alex King" };

    expect(formatTimestamp(timestamp)).toBe(new Date(timestamp).toLocaleString());
    expect(formatActor("userId", names)).toBe("Alex King");
    expect(formatActor("missing", names)).toBe("Unknown user");
    expect(formatActor(null, names)).toBe("System / legacy");
  });

  it("formats logged duration consistently", () => {
    expect(formatLoggedTime(0.25)).toBe("15 min");
    expect(formatLoggedTime(2)).toBe("2 hr");
    expect(formatLoggedTime(2.5)).toBe("2 hr 30 min");
  });

  it("formats visit statuses consistently", () => {
    expect(formatVisitStatus("in_progress")).toBe("In progress");
    expect(formatVisitStatus("completed")).toBe("Completed");
    expect(formatVisitStatus("cancelled")).toBe("Cancelled");
  });
});
