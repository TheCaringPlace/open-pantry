import {
  financialSummaryRowSchema,
  type FinancialSummaryRow,
} from "@thecaringplace/open-pantry-contracts";
import Papa from "papaparse";

export type FinancialCsvPreviewRow = {
  line: number;
  columns: string[];
  data: FinancialSummaryRow | null;
  errors: string[];
};

export type FinancialCsvPreview = {
  rows: FinancialCsvPreviewRow[];
  fileErrors: string[];
};

export function previewFinancialCsv(source: string): FinancialCsvPreview {
  const parsedCsv = Papa.parse<string[]>(source, {
    dynamicTyping: false,
    skipEmptyLines: "greedy",
  });
  const fileErrors: string[] = [];
  const errorsByRow = new Map<number, string[]>();
  for (const parseError of parsedCsv.errors) {
    if (parseError.row === undefined) {
      fileErrors.push(`Unable to parse CSV: ${parseError.message}`);
      continue;
    }
    const errors = errorsByRow.get(parseError.row) ?? [];
    errors.push(`CSV syntax error: ${parseError.message}`);
    errorsByRow.set(parseError.row, errors);
  }
  if (!parsedCsv.data.length) {
    fileErrors.push("The CSV file does not contain any financial summary rows.");
  }
  if (parsedCsv.data.length > 10_000) {
    fileErrors.push("The CSV file cannot contain more than 10,000 rows.");
  }

  const rows = parsedCsv.data.map((columns, index): FinancialCsvPreviewRow => {
    const errors = [...(errorsByRow.get(index) ?? [])];
    if (columns.length !== 6) {
      errors.push(`CSV row ${index + 1} must contain exactly 6 columns.`);
      return { line: index + 1, columns, data: null, errors };
    }
    const [yearText, monthText, typeText, category, name, valueText] = columns;
    const month = monthText?.toLowerCase() === "all_year" ? "00" : monthText;
    if (!yearText || !/^\d{4}$/.test(yearText)) {
      errors.push(`CSV row ${index + 1} must use a four-digit year.`);
    }
    if (!month || !/^(00|0[1-9]|1[0-2])$/.test(month)) {
      errors.push(`CSV row ${index + 1} must use 00, all_year, or a month from 01 to 12.`);
    }
    const type = normalizeFinancialType(typeText);
    if (!type) {
      errors.push(`CSV row ${index + 1} must use income, incomes, expense, or expenses.`);
    }
    if (!valueText || !/^\d+(?:\.\d{1,2})?$/.test(valueText)) {
      errors.push(
        `CSV row ${index + 1} must use a non-negative value with no more than two decimal places.`,
      );
    }

    if (errors.length || !type) {
      return { line: index + 1, columns, data: null, errors };
    }
    const result = financialSummaryRowSchema.safeParse({
      year: Number(yearText),
      month,
      type,
      category,
      name,
      value: Number(valueText),
    });
    if (!result.success) {
      errors.push(...result.error.issues.map((issue) => issue.message));
      return { line: index + 1, columns, data: null, errors };
    }
    return { line: index + 1, columns, data: result.data, errors };
  });

  return { rows, fileErrors };
}

export function parseFinancialCsv(source: string): FinancialSummaryRow[] {
  const preview = previewFinancialCsv(source);
  if (preview.fileErrors.length) {
    throw new Error(preview.fileErrors[0]);
  }
  const invalid = preview.rows.find((row) => row.errors.length);
  if (invalid) {
    throw new Error(invalid.errors[0]);
  }
  const rows = preview.rows.flatMap((row) => (row.data ? [row.data] : []));
  if (!rows.length) {
    throw new Error("The CSV file does not contain any financial summary rows.");
  }
  return rows;
}

function normalizeFinancialType(type: string | undefined): "income" | "expense" | null {
  switch (type?.toLowerCase()) {
    case "income":
    case "incomes":
      return "income";
    case "expense":
    case "expenses":
      return "expense";
    default:
      return null;
  }
}
