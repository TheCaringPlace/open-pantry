import { AdminCard } from "../components/AdminCard.js";
import { useEffect, useRef, useState } from "preact/hooks";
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
      <AttachmentTagSettings />
    </div>
  );
}

function AttachmentTagSettings() {
  const [tagsText, setTagsText] = useState("");
  const [working, setWorking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getSystemConfiguration()
      .then((configuration) => {
        if (active) {
          setTagsText(configuration.attachments.tags.join("\n"));
        }
        return configuration;
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Unable to load attachment tags.");
        }
      })
      .finally(() => {
        if (active) {
          setWorking(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function saveTags() {
    const tags = tagsText
      .split("\n")
      .map((tag) => tag.trim())
      .filter(Boolean);
    if (
      tags.length > 100 ||
      tags.some((tag) => tag.length > 40) ||
      new Set(tags).size !== tags.length
    ) {
      setError("Use up to 100 unique tags, with no tag longer than 40 characters.");
      return;
    }
    setWorking(true);
    setError(null);
    setNotice(null);
    try {
      const configuration = await getSystemConfiguration();
      await importSystemConfiguration({ ...configuration, attachments: { tags } });
      setNotice("Attachment tag options saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save attachment tag options.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <AdminCard class="max-w-3xl space-y-4">
      <div>
        <h2 class="text-lg font-semibold text-slate-900">Attachment tag options</h2>
        <p class="mt-1 text-sm leading-6 text-slate-600">
          Choose the optional tags staff can apply to attachments. Enter one tag per line. Existing
          attachments keep their tags if an option is later removed.
        </p>
      </div>
      {error && (
        <Notice tone="warning" role="alert">
          {error}
        </Notice>
      )}
      {notice && <Notice>{notice}</Notice>}
      <label class="block space-y-1.5">
        <span class="text-sm font-semibold text-slate-700">Available tags</span>
        <textarea
          class="min-h-32 w-full rounded-lg border border-slate-300 px-3 py-2"
          disabled={working}
          maxLength={5000}
          onInput={(event) => setTagsText(event.currentTarget.value)}
          value={tagsText}
        />
      </label>
      <Button disabled={working} onClick={() => void saveTags()} type="button" variant="primary">
        {working ? "Please wait…" : "Save tag options"}
      </Button>
    </AdminCard>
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
