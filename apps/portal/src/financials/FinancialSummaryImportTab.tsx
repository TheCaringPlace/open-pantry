import { useRef, useState } from "preact/hooks";
import { useMutation, useQueryClient } from "@tanstack/preact-query";
import {
  financialSummaryRowsSchema,
  type FinancialSummaryRow,
  type FinancialBudgets,
  type FinancialCategories,
} from "@thecaringplace/open-pantry-contracts";
import { Button } from "@thecaringplace/open-pantry-ui";
import { distance } from "fastest-levenshtein";
import { Upload } from "lucide-preact";
import { AdminCard } from "../components/AdminCard.js";
import { Table, TableHead } from "../components/Table.js";
import { importFinancialSummaries } from "../reports/api.js";
import { previewFinancialCsv, type FinancialCsvPreviewRow } from "./financialCsv.js";
import {
  financialMonthLabel,
  financialMoneyFormat,
  normalizeFinancialRow,
} from "./financialSummaryUtils.js";

type Props = {
  categories: FinancialCategories | null;
  budgets: FinancialBudgets | null;
  settingsLoading: boolean;
  onError: (message: string | null) => void;
  onImported: (message: string) => void;
};

type CsvPreview = {
  fileName: string;
  rows: FinancialCsvPreviewRow[];
  fileErrors: string[];
};

type FinancialMapping = Pick<FinancialSummaryRow, "type" | "category" | "name">;

type UnmappedValue = {
  key: string;
  source: FinancialMapping;
  year: number;
  lines: number[];
};

export function FinancialSummaryImportTab({
  categories,
  budgets,
  settingsLoading,
  onError,
  onImported,
}: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [csvPreview, setCsvPreview] = useState<CsvPreview | null>(null);
  const [mappings, setMappings] = useState<Record<string, string>>({});
  const [working, setWorking] = useState(false);
  const queryClient = useQueryClient();
  const importMutation = useMutation({
    mutationFn: importFinancialSummaries,
    gcTime: 0,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["financial-summaries"] }),
        queryClient.invalidateQueries({ queryKey: ["financial-overview"] }),
      ]);
    },
  });

  async function handleCsvFile(event: Event) {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) {
      return;
    }
    const file = input.files?.[0];
    input.value = "";
    if (!file) {
      return;
    }
    onError(null);
    setCsvPreview(null);
    setMappings({});
    if (!categories || !budgets || settingsLoading) {
      onError("Financial categories are still loading. Try again in a moment.");
      return;
    }
    try {
      const parsed = previewFinancialCsv(await file.text());
      setCsvPreview({ fileName: file.name, rows: parsed.rows, fileErrors: parsed.fileErrors });
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Unable to read this CSV file.");
    }
  }

  const readySettings = !settingsLoading && categories && budgets ? { categories, budgets } : null;

  const previewRows =
    csvPreview && readySettings
      ? csvPreview.rows.map((row) => {
          if (!row.data || row.errors.length) {
            return row;
          }
          const key = unmappedValueKey(row.data);
          const selectedMapping = mappings[key];
          const mapping = selectedMapping ? parseFinancialMapping(selectedMapping) : null;
          const data = mapping ? { ...row.data, ...mapping } : row.data;
          const validation = normalizeFinancialRow(
            data,
            readySettings.categories,
            readySettings.budgets.currentYear,
          );
          if (!validation.error) {
            return { ...row, data: validation.data };
          }
          if (!mapping && isMappingRequiredError(validation.error)) {
            return { ...row, data: null };
          }
          return { ...row, data: null, errors: [...row.errors, validation.error] };
        })
      : [];

  const unmappedValues =
    csvPreview && readySettings
      ? collectUnmappedValues(
          csvPreview.rows,
          mappings,
          readySettings.categories,
          readySettings.budgets,
        )
      : [];

  async function importCsvPreview() {
    if (!csvPreview || csvPreview.fileErrors.length) {
      return;
    }
    if (!readySettings) {
      onError("Financial categories are still loading. Try again in a moment.");
      return;
    }
    const invalidRows = previewRows.filter((row) => row.errors.length > 0);
    const rows = previewRows.flatMap((row) => (row.data ? [row.data] : []));
    if (invalidRows.length) {
      onError("Fix the invalid rows in the CSV file before importing.");
      return;
    }
    if (unmappedValues.length) {
      onError("Map every unmapped category/name value before importing.");
      return;
    }
    const parsed = financialSummaryRowsSchema.safeParse(rows);
    if (!parsed.success) {
      onError(parsed.error.issues[0]?.message ?? "Check the CSV rows and try again.");
      return;
    }
    setWorking(true);
    onError(null);
    try {
      const result = await importMutation.mutateAsync(parsed.data);
      setCsvPreview(null);
      onImported(`Imported ${result.imported} financial row${result.imported === 1 ? "" : "s"}.`);
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Unable to import financial records.");
    } finally {
      setWorking(false);
    }
  }

  const validRows = previewRows.filter((row) => row.data && !row.errors.length);
  const invalidRows = previewRows.filter((row) => row.errors.length > 0);

  return (
    <AdminCard class="space-y-4">
      <div>
        <h2 class="text-xl font-semibold text-slate-900">Import from CSV</h2>
        <p class="mt-1 text-sm leading-6 text-slate-600">
          Choose a CSV file to preview and validate before importing.
        </p>
      </div>
      <p class="text-sm leading-6 text-slate-600">
        Choose a headerless CSV with exactly six columns per row: year, month, type, category, name,
        value. Use 00 or all_year for an annual record. The file is checked in your browser before
        structured rows are sent to the server.
      </p>
      <code class="block break-all rounded bg-slate-50 p-3 text-xs text-slate-700">
        2026,00,income,church_contributions,St. Peter&apos;s United Church of Christ,300
      </code>
      <input
        accept="text/csv,.csv"
        aria-label="Choose financial records CSV file"
        class="sr-only"
        disabled={working || settingsLoading}
        onChange={(event) => void handleCsvFile(event)}
        ref={fileInput}
        type="file"
      />
      <Button
        disabled={working || settingsLoading}
        onClick={() => fileInput.current?.click()}
        type="button"
        variant="secondary"
      >
        <Upload aria-hidden="true" size={16} />
        {(() => {
          if (working) {
            return "Importing…";
          }
          if (csvPreview) {
            return "Choose a different CSV";
          }
          return "Choose CSV file";
        })()}
      </Button>
      {csvPreview && (
        <div class="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div>
            <h3 class="font-semibold text-slate-900">Preview: {csvPreview.fileName}</h3>
            <p class="mt-1 text-sm text-slate-600">
              {validRows.length} valid row{validRows.length === 1 ? "" : "s"} · {invalidRows.length}{" "}
              invalid row
              {invalidRows.length === 1 ? "" : "s"}
              {unmappedValues.length
                ? ` · ${unmappedValues.length} value${unmappedValues.length === 1 ? "" : "s"} to map`
                : ""}
              {csvPreview.fileErrors.length
                ? ` · ${csvPreview.fileErrors.length} file-level error${csvPreview.fileErrors.length === 1 ? "" : "s"}`
                : ""}
            </p>
          </div>
          {csvPreview.fileErrors.length > 0 && (
            <ul class="list-inside list-disc text-sm text-rose-800" role="alert">
              {csvPreview.fileErrors.map((fileError) => (
                <li key={fileError}>{fileError}</li>
              ))}
            </ul>
          )}
          {invalidRows.length > 0 && (
            <div class="space-y-2" role="alert">
              <h4 class="text-sm font-semibold text-rose-800">Rows to fix</h4>
              <ul class="max-h-56 list-inside list-disc space-y-1 overflow-y-auto text-sm text-rose-800">
                {invalidRows.map((row) => (
                  <li key={row.line}>
                    Row {row.line}: {row.errors.join(" ")}
                  </li>
                ))}
              </ul>
              <p class="text-sm text-slate-600">
                Fix these rows in the CSV and choose the file again. Nothing has been imported.
              </p>
            </div>
          )}
          {readySettings && unmappedValues.length > 0 && (
            <section aria-labelledby="financial-unmapped-heading" class="space-y-3">
              <div>
                <h4 class="text-sm font-semibold text-amber-900" id="financial-unmapped-heading">
                  Map unrecognized category/name values
                </h4>
                <p class="mt-1 text-sm text-slate-600">
                  Select the financial definition each CSV value should use. Suggestions are ordered
                  by similarity; review each selection before importing.
                </p>
              </div>
              <div class="space-y-3">
                {unmappedValues.map((unmapped) => {
                  const candidates = getMappingCandidates(
                    unmapped,
                    readySettings.categories,
                    readySettings.budgets.currentYear,
                  );
                  return (
                    <label
                      class="grid gap-1 text-sm font-semibold text-slate-700"
                      key={unmapped.key}
                    >
                      <span>
                        {unmapped.source.type}: {unmapped.source.category} / {unmapped.source.name}
                        <span class="ml-2 font-normal text-slate-500">
                          ({unmapped.lines.length} row{unmapped.lines.length === 1 ? "" : "s"})
                        </span>
                      </span>
                      <select
                        aria-label={`Map ${unmapped.source.category} / ${unmapped.source.name}`}
                        class="min-h-11 rounded-md border border-slate-300 bg-white px-3 py-2 font-normal"
                        onChange={(event) => {
                          setMappings((current) => ({
                            ...current,
                            [unmapped.key]: event.currentTarget.value,
                          }));
                        }}
                        value={mappings[unmapped.key] ?? ""}
                      >
                        <option value="">Select a category and name</option>
                        {candidates.map((candidate) => (
                          <option
                            key={financialMappingKey(candidate)}
                            value={JSON.stringify(candidate)}
                          >
                            {candidate.category} / {candidate.name}
                          </option>
                        ))}
                      </select>
                      {!candidates.length && (
                        <span class="font-normal text-rose-800">
                          No active definitions are available for this type and year.
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </section>
          )}
          {validRows.length > 0 && (
            <div class="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <Table wrapperClass="max-h-72 overflow-auto">
                <TableHead variant="sticky">
                  <tr>
                    <th class="whitespace-nowrap px-3 py-2" scope="col">
                      Row
                    </th>
                    <th class="whitespace-nowrap px-3 py-2" scope="col">
                      Month
                    </th>
                    <th class="whitespace-nowrap px-3 py-2" scope="col">
                      Type
                    </th>
                    <th class="whitespace-nowrap px-3 py-2" scope="col">
                      Category
                    </th>
                    <th class="whitespace-nowrap px-3 py-2" scope="col">
                      Name
                    </th>
                    <th class="whitespace-nowrap px-3 py-2 text-right" scope="col">
                      Amount
                    </th>
                  </tr>
                </TableHead>
                <tbody class="divide-y divide-slate-100">
                  {validRows.slice(0, 100).map((previewRow) => {
                    const row = previewRow.data;
                    if (!row) {
                      return null;
                    }
                    return (
                      <tr key={previewRow.line}>
                        <td class="whitespace-nowrap px-3 py-2">{previewRow.line}</td>
                        <td class="whitespace-nowrap px-3 py-2">
                          {financialMonthLabel(row.month)}
                        </td>
                        <td class="whitespace-nowrap px-3 py-2">{row.type}</td>
                        <td class="whitespace-nowrap px-3 py-2">{row.category}</td>
                        <td class="whitespace-nowrap px-3 py-2">{row.name}</td>
                        <td class="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                          {financialMoneyFormat.format(row.value)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
              {validRows.length > 100 && (
                <p class="px-3 py-2 text-xs text-slate-500">
                  Showing the first 100 of {validRows.length} valid rows.
                </p>
              )}
            </div>
          )}
          <div class="flex flex-wrap items-center justify-between gap-3">
            <p class="text-sm text-slate-600">
              Existing matching records will be updated when imported.
            </p>
            <Button
              disabled={
                working ||
                !readySettings ||
                !validRows.length ||
                invalidRows.length > 0 ||
                unmappedValues.length > 0 ||
                csvPreview.fileErrors.length > 0
              }
              onClick={() => void importCsvPreview()}
              type="button"
              variant="primary"
            >
              {working
                ? "Importing…"
                : `Import ${validRows.length} row${validRows.length === 1 ? "" : "s"}`}
            </Button>
          </div>
        </div>
      )}
    </AdminCard>
  );
}

function financialMappingKey(mapping: FinancialMapping): string {
  return JSON.stringify([mapping.type, mapping.category, mapping.name]);
}

function unmappedValueKey(row: FinancialSummaryRow): string {
  return JSON.stringify([row.year, row.type, row.category, row.name]);
}

function parseFinancialMapping(value: string): FinancialMapping | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "type" in parsed &&
      (parsed.type === "income" || parsed.type === "expense") &&
      "category" in parsed &&
      typeof parsed.category === "string" &&
      "name" in parsed &&
      typeof parsed.name === "string"
    ) {
      return { type: parsed.type, category: parsed.category, name: parsed.name };
    }
  } catch {
    return null;
  }
  return null;
}

function isMappingRequiredError(error: string): boolean {
  return (
    (error.startsWith("No ") && error.includes("category/name definition")) ||
    error.startsWith("More than one ")
  );
}

function collectUnmappedValues(
  rows: FinancialCsvPreviewRow[],
  mappings: Record<string, string>,
  categories: FinancialCategories | null,
  budgets: FinancialBudgets | null,
): UnmappedValue[] {
  if (!categories || !budgets) {
    return [];
  }
  const grouped = new Map<string, UnmappedValue>();
  for (const row of rows) {
    if (!row.data || row.errors.length) {
      continue;
    }
    const key = unmappedValueKey(row.data);
    if (mappings[key]) {
      continue;
    }
    const validation = normalizeFinancialRow(row.data, categories, budgets.currentYear);
    if (!validation.error || !isMappingRequiredError(validation.error)) {
      continue;
    }
    const existing = grouped.get(key);
    if (existing) {
      existing.lines.push(row.line);
    } else {
      grouped.set(key, {
        key,
        source: { type: row.data.type, category: row.data.category, name: row.data.name },
        year: row.data.year,
        lines: [row.line],
      });
    }
  }
  return [...grouped.values()];
}

function getMappingCandidates(
  unmapped: UnmappedValue,
  categories: FinancialCategories,
  currentBudgetYear: number,
): FinancialMapping[] {
  const sourceText = `${unmapped.source.category} ${unmapped.source.name}`.toLowerCase();
  return categories.categories
    .filter(
      (category) =>
        category.type === unmapped.source.type &&
        (unmapped.year !== currentBudgetYear || category.active),
    )
    .flatMap((category) =>
      category.names
        .filter((name) => unmapped.year !== currentBudgetYear || name.active)
        .map((name) => ({ type: category.type, category: category.category, name: name.name })),
    )
    .toSorted((left, right) => {
      const leftLabel = `${left.category} ${left.name}`;
      const rightLabel = `${right.category} ${right.name}`;
      return (
        distance(sourceText, leftLabel.toLowerCase()) -
          distance(sourceText, rightLabel.toLowerCase()) || leftLabel.localeCompare(rightLabel)
      );
    });
}
