import { describe, expect, it } from "vitest";
import {
  formatReportTextValue,
  reportNumericValue,
  reportTextValue,
} from "../src/reports/reportValues.js";

describe("report value formatting", () => {
  it("converts supported report values to text and ignores unsupported values", () => {
    expect(reportTextValue("value")).toBe("value");
    expect(reportTextValue(12)).toBe("12");
    expect(reportTextValue(false)).toBe("false");
    expect(reportTextValue(null)).toBe("");
    expect(reportTextValue({ value: "unsupported" })).toBe("");
  });

  it("parses finite numeric values and returns null for empty or invalid values", () => {
    expect(reportNumericValue(12)).toBe(12);
    expect(reportNumericValue("12.5")).toBe(12.5);
    expect(reportNumericValue("")).toBeNull();
    expect(reportNumericValue("not a number")).toBeNull();
    expect(reportNumericValue(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("formats nulls and monthly period values consistently", () => {
    expect(formatReportTextValue(null, "period")).toBe("—");
    expect(formatReportTextValue("2026-01", "period")).toBe("Jan 2026");
    expect(formatReportTextValue("value", "name")).toBe("value");
  });
});
