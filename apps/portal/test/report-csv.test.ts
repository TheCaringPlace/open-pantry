import { describe, expect, it } from "vitest";
import { reportResultSchema } from "@thecaringplace/open-pantry-contracts";
import { createReportCsv } from "../src/reports/reportCsv.js";
import { parseFinancialCsv, previewFinancialCsv } from "../src/financials/financialCsv.js";

describe("createReportCsv", () => {
  it("exports chart labels and values, including dynamically grouped series", () => {
    const result = reportResultSchema.parse({
      report: {
        id: "services",
        title: "Services delivered",
        description: "Service activity.",
        sections: [
          {
            type: "chart",
            query: "trend",
            title: "Monthly service trends",
            chartType: "line",
            labelField: "period",
            series: [{ labelField: "serviceName", valueField: "quantity" }],
          },
          {
            type: "chart",
            query: "gender",
            title: "Gender",
            chartType: "pie",
            labelField: "label",
            series: [{ label: "Clients", valueField: "clients" }],
          },
        ],
      },
      filters: { from: "2026-01-01", to: "2026-02-28" },
      generatedAt: "2026-03-01T00:00:00Z",
      datasets: {
        trend: [
          { period: "2026-01", serviceName: "Food", quantity: 3 },
          { period: "2026-01", serviceName: "Transport", quantity: 2 },
          { period: "2026-02", serviceName: "Food", quantity: 4 },
        ],
        gender: [
          { label: "Female, woman", clients: 5 },
          { label: "Male", clients: 3 },
        ],
      },
    });

    const csv = createReportCsv(result, "All facilities");

    expect(csv).toContain('"Monthly service trends"\r\n');
    expect(csv).toContain('"label","Food","Transport"');
    expect(csv).toContain(
      '"Services delivered","2026-01-01","2026-02-28","All facilities","2026-01","3","2"',
    );
    expect(csv).toContain(
      '"Services delivered","2026-01-01","2026-02-28","All facilities","2026-02","4",""',
    );
    expect(csv).toContain('"Gender"\r\n');
    expect(csv).toContain('"label","Clients"');
    expect(csv).toContain('"Female, woman","5"');
  });
});

describe("parseFinancialCsv", () => {
  it("parses the six-column summary format with standard quoted CSV fields", () => {
    expect(
      parseFinancialCsv('2026,01,income,church_contributions,"St. Peter\'s, UCC",300.45\r\n'),
    ).toEqual([
      {
        year: 2026,
        month: "01",
        type: "income",
        category: "church_contributions",
        name: "St. Peter's, UCC",
        value: 300.45,
      },
    ]);
  });

  it("normalizes 00 and all_year to the annual month value", () => {
    expect(
      parseFinancialCsv(
        "2026,00,income,donations,Community,300\n2026,ALL_YEAR,income,donations,Community,400",
      ).map(({ month, value }) => ({ month, value })),
    ).toEqual([
      { month: "00", value: 300 },
      { month: "00", value: 400 },
    ]);
  });

  it("rejects rows with the wrong number of columns or invalid values", () => {
    expect(() => parseFinancialCsv("2026,01,income,church,St. Peter,300,extra")).toThrow(
      "exactly 6 columns",
    );
    expect(() => parseFinancialCsv("2026,13,income,church,St. Peter,300")).toThrow();
    expect(() => parseFinancialCsv("2026,01,income,church,St. Peter,300.456")).toThrow(
      "no more than two decimal places",
    );
  });

  it("accepts plural income and expense types without changing name or category casing", () => {
    expect(
      parseFinancialCsv(
        '2026,01,incomes,Church_Contributions,"St. Peter\'s, UCC",300\n2026,02,Expenses,Food,Produce,25',
      ),
    ).toEqual([
      {
        year: 2026,
        month: "01",
        type: "income",
        category: "Church_Contributions",
        name: "St. Peter's, UCC",
        value: 300,
      },
      {
        year: 2026,
        month: "02",
        type: "expense",
        category: "Food",
        name: "Produce",
        value: 25,
      },
    ]);
  });

  it("returns valid structured rows alongside row-level errors for a preview", () => {
    const preview = previewFinancialCsv(
      "2026,01,income,donations,Community,100\n2026,13,income,donations,Community,50",
    );

    expect(preview.fileErrors).toEqual([]);
    expect(preview.rows[0]).toMatchObject({
      line: 1,
      data: {
        year: 2026,
        month: "01",
        type: "income",
        category: "donations",
        name: "Community",
        value: 100,
      },
      errors: [],
    });
    expect(preview.rows[1]?.data).toBeNull();
    expect(preview.rows[1]?.errors).toContain(
      "CSV row 2 must use 00, all_year, or a month from 01 to 12.",
    );
  });
});
