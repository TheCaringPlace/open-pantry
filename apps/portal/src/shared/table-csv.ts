import Papa from "papaparse";
import { globalRegistry } from "zod";
import type { ZodObject, ZodRawShape } from "zod";
import type { $ZodType } from "zod/v4/core";

export type ExportColumn<T> = {
  key: string;
  label: string;
  value: (row: T) => unknown;
};

export function getSchemaExportColumns<T extends object>(
  schema: ZodObject<ZodRawShape>,
  configuredFields: ReadonlyArray<{ key: string; label: string }> = [],
): ExportColumn<T>[] {
  const configuredLabels = new Map(configuredFields.map(({ key, label }) => [key, label]));
  const columns: ExportColumn<T>[] = [];
  for (const [key, fieldSchema] of Object.entries(schema.shape)) {
    if (key === "customFields") {
      const customFields = configuredFields.filter((field) =>
        field.key.startsWith("customFields."),
      );
      if (customFields.length) {
        columns.push(
          ...customFields.map(({ key: fieldKey, label }) => ({
            key: fieldKey,
            label,
            value: (row: T) => getExportValue(row, fieldKey),
          })),
        );
        continue;
      }
    }
    columns.push({
      key,
      label: configuredLabels.get(key) ?? schemaFieldLabel(fieldSchema, key),
      value: (row) => Reflect.get(row, key),
    });
  }
  return columns;
}

export function createTableCsv<T>(rows: T[], columns: ExportColumn<T>[]): string {
  const fields = columns.map(({ label }) => label);
  const data = rows.map((row) => columns.map(({ value }) => csvValue(value(row))));
  return Papa.unparse({ fields, data }, { newline: "\r\n", escapeFormulae: /^[\s]*[=+\-@]/ });
}

export function downloadTableCsv<T>(filename: string, rows: T[], columns: ExportColumn<T>[]) {
  const csv = createTableCsv(rows, columns);
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${filename}.csv`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function csvValue(value: unknown): unknown {
  if (value === null || value === undefined) {
    return "";
  }
  if (Array.isArray(value)) {
    return value.map((item) => (typeof item === "string" ? item : JSON.stringify(item))).join(", ");
  }
  if (typeof value === "object" && !(value instanceof Date)) {
    return JSON.stringify(value);
  }
  return value;
}

function exportFieldLabel(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b(id|url|api|dob)\b/gi, (part) => part.toUpperCase())
    .replace(/^\w/, (part) => part.toUpperCase());
}

function schemaFieldLabel(fieldSchema: $ZodType, key: string): string {
  return globalRegistry.get(fieldSchema)?.title ?? exportFieldLabel(key);
}

function getExportValue(row: object, path: string): unknown {
  return path.split(".").reduce<unknown>((value, key) => {
    if (typeof value !== "object" || value === null) {
      return null;
    }
    return Reflect.get(value, key);
  }, row);
}
