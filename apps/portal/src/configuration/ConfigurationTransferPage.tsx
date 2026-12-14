import { AdminCard } from "../components/AdminCard.js";
import { useEffect, useRef, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { ErrorContent, Notice, Button } from "@thecaringplace/open-pantry-ui";
import { JsonTransferActions } from "../components/JsonTransferActions.js";
import { PageHeading } from "../components/PageHeading.js";
import { getSystemConfiguration, importSystemConfiguration } from "./api.js";
import { useRecentItem } from "../home/useRecentItem.js";
import { downloadJsonFile } from "../shared/download-json.js";
import type { SystemConfigurationInput } from "@thecaringplace/open-pantry-contracts";

export default function ConfigurationTransferPage() {
  useRecentItem({ type: "page", link: "/portal/configuration" });
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [imported, setImported] = useState(false);
  const queryClient = useQueryClient();
  const importMutation = useMutation({
    mutationFn: importSystemConfiguration,
    gcTime: 0,
    onSuccess: async (configuration) => {
      queryClient.setQueryData(["system-configuration"], configuration);
      await Promise.all(
        [
          "forms-configuration",
          "income-band-settings",
          "role-access",
          "financial-settings",
          "reports-catalog",
          "attachments",
        ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      );
    },
  });

  async function exportConfiguration() {
    setWorking(true);
    setError(null);
    setNotice(null);
    try {
      const configuration = await queryClient.fetchQuery({
        queryKey: ["system-configuration"],
        queryFn: getSystemConfiguration,
        staleTime: 0,
      });
      downloadJsonFile(configuration, "pantry-configuration");
      setNotice("Configuration exported. Keep the downloaded file somewhere secure.");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to export configuration.");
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
      `Import ${file.name}? This replaces the current branding, form definitions, income bands, role permissions, financial categories and names, annual budgets, and attachment tag options. This cannot be undone.`,
    );
    if (!confirmed) {
      return;
    }

    setWorking(true);
    try {
      await importMutation.mutateAsync(configuration);
      setImported(true);
      setNotice(
        "Configuration imported. Reload the app to apply the imported settings everywhere.",
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to import configuration.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div class="max-w-3xl space-y-6">
      <PageHeading title="Import/Export" />
      <AdminCard class="space-y-5">
        <p class="text-sm leading-6 text-slate-600">
          Export or import the version 1 settings that define how this pantry is configured. A
          backup includes branding, form definitions, income bands, role permissions, financial
          categories and names, annual budgets, and attachment tag options. Importing requires
          settings and user management access; changing financial settings also requires Financials
          access. It does not include monthly financial summaries or people, household-member,
          visit, facility, service, or user records.
        </p>

        {error && (
          <Notice tone="warning" role="alert">
            <ErrorContent error={error} />
          </Notice>
        )}
        {notice && <Notice>{notice}</Notice>}

        <JsonTransferActions
          exportDescription="Download a versioned JSON file containing the current settings."
          importDescription="Import a configuration JSON file. The server validates it before applying any settings."
          exportLabel="Export configuration"
          chooseFileLabel="Choose configuration file"
          fileInputLabel="Choose a configuration JSON file"
          working={working}
          onExport={() => void exportConfiguration()}
          onFileChange={(event) => void handleFileChange(event)}
        />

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
  const queryClient = useQueryClient();
  const configurationQuery = useQuery({
    queryKey: ["system-configuration"],
    queryFn: getSystemConfiguration,
  });
  const [tagsText, setTagsText] = useState("");
  const initializedRef = useRef(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (configurationQuery.data && !initializedRef.current) {
      initializedRef.current = true;
      setTagsText(configurationQuery.data.attachments.tags.join("\n"));
    }
    if (configurationQuery.error) {
      setError(
        configurationQuery.error instanceof Error
          ? configurationQuery.error
          : "Unable to load attachment tags.",
      );
    }
  }, [configurationQuery.data, configurationQuery.error]);
  const saveMutation = useMutation({
    mutationFn: async (tags: string[]) => {
      const configuration = await queryClient.fetchQuery({
        queryKey: ["system-configuration"],
        queryFn: getSystemConfiguration,
        staleTime: 0,
      });
      return importSystemConfiguration({ ...configuration, attachments: { tags } });
    },
    gcTime: 0,
    onSuccess: (configuration) => {
      queryClient.setQueryData(["system-configuration"], configuration);
      initializedRef.current = true;
      setTagsText(configuration.attachments.tags.join("\n"));
    },
  });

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
      await saveMutation.mutateAsync(tags);
      setNotice("Attachment tag options saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause : "Unable to save attachment tag options.");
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
          <ErrorContent error={error} />
        </Notice>
      )}
      {notice && <Notice>{notice}</Notice>}
      <label class="block space-y-1.5">
        <span class="text-sm font-semibold text-slate-700">Available tags</span>
        <textarea
          class="min-h-32 w-full rounded-lg border border-slate-300 px-3 py-2"
          disabled={working || configurationQuery.isLoading}
          maxLength={5000}
          onInput={(event) => setTagsText(event.currentTarget.value)}
          value={tagsText}
        />
      </label>
      <Button
        disabled={working || configurationQuery.isLoading || saveMutation.isPending}
        onClick={() => void saveTags()}
        type="button"
        variant="primary"
      >
        {working || saveMutation.isPending ? "Please wait…" : "Save tag options"}
      </Button>
    </AdminCard>
  );
}
