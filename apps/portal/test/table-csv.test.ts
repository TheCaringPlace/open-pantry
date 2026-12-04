import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createTableCsv, getSchemaExportColumns } from "../src/shared/table-csv.js";
import { fetchAllPages } from "../src/shared/pagination.js";

describe("getSchemaExportColumns", () => {
  it("uses schema fields and configured custom fields without inspecting records", () => {
    type RecordRow = {
      firstName: string;
      legacyId?: string;
      customFields: Record<string, unknown>;
    };
    const schema = z.object({
      firstName: z.string().meta({ title: "First name" }),
      legacyId: z.string().optional(),
      customFields: z.record(z.string(), z.unknown()),
    });
    const columns = getSchemaExportColumns<RecordRow>(schema, [
      { key: "customFields.favoriteColor", label: "Favorite color" },
    ]);

    expect(columns.map(({ key, label }) => [key, label])).toEqual([
      ["firstName", "First name"],
      ["legacyId", "Legacy ID"],
      ["customFields.favoriteColor", "Favorite color"],
    ]);
    const legacyIdColumn = columns.find(({ key }) => key === "legacyId");
    expect(legacyIdColumn?.value({ firstName: "Lee", legacyId: "old-2", customFields: {} })).toBe(
      "old-2",
    );
    const customFieldColumn = columns.find(({ key }) => key === "customFields.favoriteColor");
    expect(
      customFieldColumn?.value({
        firstName: "Sam",
        customFields: { favoriteColor: "blue" },
      }),
    ).toBe("blue");
    expect(
      customFieldColumn?.value({ firstName: "Lee", legacyId: "old-2", customFields: {} }),
    ).toBeUndefined();
  });

  it("exports dynamic custom fields as a single value when no definitions exist", () => {
    const schema = z.object({ customFields: z.record(z.string(), z.unknown()) });
    const columns = getSchemaExportColumns<{ customFields: Record<string, unknown> }>(schema);

    expect(columns.map(({ key, label }) => [key, label])).toEqual([
      ["customFields", "Custom Fields"],
    ]);
  });
});

describe("createTableCsv", () => {
  it("exports selected columns with standard CSV escaping", () => {
    const csv = createTableCsv(
      [{ name: 'A "quoted", name', phone: "line one\nline two", omitted: "secret" }],
      [
        { key: "name", label: "Person", value: (row) => row.name },
        { key: "phone", label: "Phone", value: (row) => row.phone },
      ],
    );

    expect(csv).toBe('Person,Phone\r\n"A ""quoted"", name","line one\nline two"');
    expect(csv).not.toContain("secret");
  });

  it("neutralizes spreadsheet formulas while leaving numeric values intact", () => {
    const csv = createTableCsv(
      [{ label: "=SUM(A1:A2)", amount: -42 }],
      [
        { key: "label", label: "Label", value: (row) => row.label },
        { key: "amount", label: "Amount", value: (row) => row.amount },
      ],
    );

    expect(csv).toBe('Label,Amount\r\n"\'=SUM(A1:A2)",-42');
  });
});

describe("fetchAllPages", () => {
  it("loads every cursor page with the current search and filters", async () => {
    const calls: unknown[] = [];
    const progress: number[] = [];
    const rows = await fetchAllPages(
      async (query) => {
        calls.push(query);
        return query.cursor ? { items: ["second"] } : { items: ["first"], cursor: "next-page" };
      },
      {
        search: "bread",
        pageSize: 100,
        filters: [{ field: "status", operator: "equals", value: "active" }],
      },
      (loadedCount) => progress.push(loadedCount),
    );

    expect(rows).toEqual(["first", "second"]);
    expect(progress).toEqual([1, 2]);
    expect(calls).toEqual([
      {
        cursor: null,
        search: "bread",
        pageSize: 100,
        filters: [{ field: "status", operator: "equals", value: "active" }],
      },
      {
        cursor: "next-page",
        search: "bread",
        pageSize: 100,
        filters: [{ field: "status", operator: "equals", value: "active" }],
      },
    ]);
  });
});
