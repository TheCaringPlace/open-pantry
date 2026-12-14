import { useState } from "preact/hooks";
import { useMutation, useQueryClient } from "@tanstack/preact-query";
import { ErrorContent, Notice } from "@thecaringplace/open-pantry-ui";
import { JsonTransferActions } from "../components/JsonTransferActions.js";
import { PageHeading } from "../components/PageHeading.js";
import { getReportsConfiguration, importReportsConfiguration } from "./api.js";
import { AdminCard } from "../components/AdminCard.js";
import { useRecentItem } from "../home/useRecentItem.js";
import { downloadJsonFile } from "../shared/download-json.js";
import type { ReportsConfigurationInput } from "@thecaringplace/open-pantry-contracts";

export default function ReportsSettingsPage() {
  useRecentItem({ type: "page", link: "/portal/settings/reports" });
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const importMutation = useMutation({
    mutationFn: importReportsConfiguration,
    gcTime: 0,
    onSuccess: async (saved) => {
      queryClient.setQueryData(["reports-configuration"], saved);
      await queryClient.invalidateQueries({ queryKey: ["reports-catalog"] });
    },
  });

  async function exportReports() {
    setWorking(true);
    setError(null);
    setNotice(null);
    try {
      const configuration = await queryClient.fetchQuery({
        queryKey: ["reports-configuration"],
        queryFn: getReportsConfiguration,
        staleTime: 0,
      });
      downloadJsonFile(configuration, "pantry-reports");
      setNotice("Report definitions exported.");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to export reports.");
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
    let configuration: ReportsConfigurationInput;
    try {
      configuration = JSON.parse(await file.text());
    } catch {
      setError("Unable to read this file. Select a valid reports JSON file.");
      return;
    }

    if (!window.confirm(`Import ${file.name}? This replaces all current report definitions.`)) {
      return;
    }
    setWorking(true);
    try {
      const saved = await importMutation.mutateAsync(configuration);
      setNotice(
        `Imported ${saved.reports.length} report definition${saved.reports.length === 1 ? "" : "s"}.`,
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to import reports.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div class="max-w-3xl space-y-6">
      <PageHeading title="Reports" />
      <AdminCard class="space-y-5">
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
            <ErrorContent error={error} />
          </Notice>
        )}
        {notice && <Notice>{notice}</Notice>}
        <JsonTransferActions
          exportDescription="Download all report definitions as a JSON file for review or editing."
          importDescription="Replace the current report definitions with a JSON file. The server validates the definitions before applying them."
          exportLabel="Export reports"
          chooseFileLabel="Choose reports file"
          fileInputLabel="Choose a reports JSON file"
          working={working}
          onExport={() => void exportReports()}
          onFileChange={(event) => void handleFileChange(event)}
        />
      </AdminCard>
    </div>
  );
}
