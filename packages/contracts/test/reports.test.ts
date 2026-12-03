import { describe, expect, it } from "vitest";
import { reportSectionSchema } from "../src/reports.js";

const pieChart = {
  type: "chart",
  query: "main",
  title: "Gender distribution",
  chartType: "pie",
  labelField: "label",
  series: [{ label: "Clients", valueField: "clients" }],
};

describe("report chart sections", () => {
  it("accepts pie charts with one data series", () => {
    expect(reportSectionSchema.safeParse(pieChart).success).toBe(true);
  });

  it("requires pie charts to have exactly one data series", () => {
    expect(
      reportSectionSchema.safeParse({
        ...pieChart,
        series: [
          { label: "Clients", valueField: "clients" },
          { label: "Households", valueField: "households" },
        ],
      }).success,
    ).toBe(false);
  });

  it("accepts one dynamic series grouped by a data field", () => {
    expect(
      reportSectionSchema.safeParse({
        type: "chart",
        query: "trend",
        title: "Top services over time",
        chartType: "line",
        labelField: "period",
        series: [{ labelField: "serviceName", valueField: "quantity" }],
      }).success,
    ).toBe(true);
  });

  it("does not allow a dynamic series label alongside a fixed label", () => {
    expect(
      reportSectionSchema.safeParse({
        type: "chart",
        query: "trend",
        title: "Top services over time",
        chartType: "line",
        labelField: "period",
        series: [{ label: "Services", labelField: "serviceName", valueField: "quantity" }],
      }).success,
    ).toBe(false);
  });
});
