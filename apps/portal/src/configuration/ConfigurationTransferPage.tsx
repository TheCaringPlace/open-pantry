import { AdminCard } from "../components/AdminCard.js";
import { useRef, useState } from "preact/hooks";
import type { SystemConfiguration } from "@thecaringplace/open-pantry-contracts";
import { Notice, Button } from "@thecaringplace/open-pantry-ui";
import { PageHeading } from "../components/PageHeading.js";
import {
  getSystemConfiguration,
  importSystemConfiguration,
  type SystemConfigurationInput,
} from "./api.js";
import { useRecentItem } from "../home/useRecentItem.js";

export default function ConfigurationTransferPage() {
  useRecentItem({ type: "page", link: "/portal/configuration" });
  const fileInput = useRef<HTMLInputElement>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [imported, setImported] = useState(false);

  async function exportConfiguration() {
    setWorking(true);
    setError(null);
    setNotice(null);
    try {
      const configuration = await getSystemConfiguration();
      downloadConfiguration(configuration);
      setNotice("Configuration exported. Keep the downloaded file somewhere secure.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to export configuration.");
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
    let configuration: SystemConfigurationInput;
    try {
      configuration = JSON.parse(await file.text());
    } catch {
      setError("Unable to read this file. Select a valid configuration JSON file.");
      return;
    }

    const confirmed = window.confirm(
      `Import ${file.name}? This replaces the current branding, form definitions, income bands, role permissions, financial categories and names, and annual budgets. This cannot be undone.`,
    );
    if (!confirmed) {
      return;
    }

    setWorking(true);
    try {
      await importSystemConfiguration(configuration);
      setImported(true);
      setNotice(
        "Configuration imported. Reload the app to apply the imported settings everywhere.",
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to import configuration.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div class="max-w-3xl space-y-6">
      <PageHeading title="Import/Export" />
      <AdminCard class="space-y-5">
        <p class="text-sm leading-6 text-slate-600">
          Export or import the version 3 settings that define how this pantry is configured. A
          backup includes branding, form definitions, income bands, role permissions, financial
          categories and names, and all annual budgets. Importing requires settings and user
          management access; changing financial settings also requires Financials access. It does
          not include monthly financial summaries or people, household-member, visit, facility,
          service, or user records.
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
              Download a versioned JSON file containing the current settings.
            </p>
            <Button
              variant="primary"
              disabled={working}
              onClick={() => void exportConfiguration()}
              type="button"
            >
              {working ? "Please wait…" : "Export configuration"}
            </Button>
          </div>

          <div class="space-y-3">
            <h2 class="text-lg font-semibold text-slate-900">Import</h2>
            <p class="text-sm leading-6 text-slate-600">
              Import a configuration JSON file. The server validates it before applying any
              settings.
            </p>
            <input
              accept="application/json,.json"
              aria-label="Choose a configuration JSON file"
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
              {working ? "Please wait…" : "Choose configuration file"}
            </Button>
          </div>
        </div>

        {imported && (
          <Button variant="primary" onClick={() => window.location.reload()} type="button">
            Reload app
          </Button>
        )}
      </AdminCard>
    </div>
  );
}

function downloadConfiguration(configuration: SystemConfiguration) {
  const blob = new Blob([`${JSON.stringify(configuration, null, 2)}\n`], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `pantry-configuration-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
