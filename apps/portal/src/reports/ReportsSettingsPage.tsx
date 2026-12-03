import { useRef, useState } from "preact/hooks";
import {
  reportsConfigurationSchema,
  type ReportsConfiguration,
} from "@thecaringplace/open-pantry-contracts";
import { Button, Notice } from "@thecaringplace/open-pantry-ui";
import { PageHeading } from "../components/PageHeading.js";
import { getReportsConfiguration, importReportsConfiguration } from "./api.js";

export default function ReportsSettingsPage() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function exportReports() {
    setWorking(true);
    setError(null);
    setNotice(null);
    try {
      downloadReports(await getReportsConfiguration());
      setNotice("Report definitions exported.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to export reports.");
    } finally {
      setWorking(false);
    }
  }

  async function handleFileChange(event: Event) {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) {
      return;
    }
    const file = input.files?.[0];
    input.value = "";
    if (!file) {
      return;
    }

    setError(null);
    setNotice(null);
    let configuration: ReportsConfiguration;
    try {
      const parsed = reportsConfigurationSchema.safeParse(JSON.parse(await file.text()) as unknown);
      if (!parsed.success) {
        setError(
          `Invalid reports file: ${parsed.error.issues[0]?.message ?? "check the file contents"}`,
        );
        return;
      }
      configuration = parsed.data;
    } catch {
      setError("Unable to read this file. Select a valid reports JSON file.");
      return;
    }

    if (!window.confirm(`Import ${file.name}? This replaces all current report definitions.`)) {
      return;
    }
    setWorking(true);
    try {
      const saved = await importReportsConfiguration(configuration);
      setNotice(
        `Imported ${saved.reports.length} report definition${saved.reports.length === 1 ? "" : "s"}.`,
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to import reports.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div class="max-w-3xl space-y-6">
      <PageHeading title="Reports" />
      <section class="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <p class="text-sm leading-6 text-slate-600">
          Export or import the versioned JSON definitions used by Service Reports. Definitions
          include SQL queries and display sections. Sections can add headings, metrics, tables, and
          charts. Charts support bar, line, and pie types, including horizontal bars and series
          grouped by a data field; table columns can use text, number, currency, or percentage
          formatting. Imported queries run read-only and use the selected date range and facility as
          parameters. Only import files from a trusted source.
        </p>
        {error && (
          <Notice tone="warning" role="alert">
            {error}
          </Notice>
        )}
        {notice && <Notice>{notice}</Notice>}
        <div class="grid gap-5 border-t border-slate-200 pt-5 sm:grid-cols-2">
          <div class="space-y-3">
            <h2 class="text-lg font-semibold text-slate-900">Export</h2>
            <p class="text-sm leading-6 text-slate-600">
              Download all report definitions as a JSON file for review or editing.
            </p>
            <Button
              variant="primary"
              disabled={working}
              onClick={() => void exportReports()}
              type="button"
            >
              {working ? "Please wait…" : "Export reports"}
            </Button>
          </div>
          <div class="space-y-3">
            <h2 class="text-lg font-semibold text-slate-900">Import</h2>
            <p class="text-sm leading-6 text-slate-600">
              Validate and replace the current report definitions with a JSON file.
            </p>
            <input
              accept="application/json,.json"
              aria-label="Choose a reports JSON file"
              class="sr-only"
              disabled={working}
              onChange={(event) => void handleFileChange(event)}
              ref={fileInput}
              type="file"
            />
            <Button
              variant="secondary"
              disabled={working}
              onClick={() => fileInput.current?.click()}
              type="button"
            >
              {working ? "Please wait…" : "Choose reports file"}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

function downloadReports(configuration: ReportsConfiguration) {
  const blob = new Blob([`${JSON.stringify(configuration, null, 2)}\n`], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `pantry-reports-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
