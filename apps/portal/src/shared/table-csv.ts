export type ExportColumn<T> = {
  key: string;
  label: string;
  value: (row: T) => unknown;
};

export function getSchemaExportColumns<T extends object>(
  schema: { shape: Record<string, unknown> },
  configuredFields: ReadonlyArray<{ key: string; label: string }> = [],
): ExportColumn<T>[] {
  const configuredLabels = new Map(configuredFields.map(({ key, label }) => [key, label]));
  const columns: ExportColumn<T>[] = [];
  for (const key of Object.keys(schema.shape)) {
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
      label: configuredLabels.get(key) ?? schemaFieldLabel(Reflect.get(schema.shape, key), key),
      value: (row) => Reflect.get(row, key),
    });
  }
  return columns;
}

export function createTableCsv<T>(rows: T[], columns: ExportColumn<T>[]): string {
  const lines = [columns.map(({ label }) => csvCell(label)).join(",")];
  for (const row of rows) {
    lines.push(columns.map(({ value }) => csvCell(value(row))).join(","));
  }
  return lines.join("\r\n");
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  const isNumber = typeof value === "number";
  let text = Array.isArray(value)
    ? value.map((item) => (typeof item === "string" ? item : JSON.stringify(item))).join(", ")
    : typeof value === "string" || typeof value === "number" || typeof value === "boolean"
      ? String(value)
      : (JSON.stringify(value) ?? "");
  if (!isNumber && /^[\s]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function exportFieldLabel(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b(id|url|api|dob)\b/gi, (part) => part.toUpperCase())
    .replace(/^\w/, (part) => part.toUpperCase());
}

function schemaFieldLabel(fieldSchema: unknown, key: string): string {
  if (typeof fieldSchema === "object" && fieldSchema !== null) {
    const meta = Reflect.get(fieldSchema, "meta");
    if (typeof meta === "function") {
      const metadata: unknown = Reflect.apply(meta, fieldSchema, []);
      if (
        typeof metadata === "object" &&
        metadata !== null &&
        typeof Reflect.get(metadata, "title") === "string"
      ) {
        return Reflect.get(metadata, "title");
      }
    }
  }
  return exportFieldLabel(key);
}

function getExportValue(row: object, path: string): unknown {
  return path.split(".").reduce<unknown>((value, key) => {
    if (typeof value !== "object" || value === null) {
      return null;
    }
    return Reflect.get(value, key);
  }, row);
}
