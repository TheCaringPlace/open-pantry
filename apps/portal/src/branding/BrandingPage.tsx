import type { TargetedEvent } from "preact";
import { useEffect, useState } from "preact/hooks";
import { useMutation } from "@tanstack/preact-query";
import { brandingSchema, type Branding } from "@thecaringplace/open-pantry-contracts";
import {
  ErrorContent,
  Notice,
  useBranding,
  Button,
  RequiredIndicator,
} from "@thecaringplace/open-pantry-ui";
import { PageHeading } from "../components/PageHeading.js";
import { saveBranding } from "./api.js";
import { AdminCard } from "../components/AdminCard.js";
import { useRecentItem } from "../home/useRecentItem.js";

export default function BrandingPage() {
  useRecentItem({ type: "page", link: "/portal/branding" });
  const { branding, refresh } = useBranding();
  const [form, setForm] = useState<Branding>(branding);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const saveMutation = useMutation({
    mutationFn: saveBranding,
    gcTime: 0,
    onSuccess: refresh,
  });

  useEffect(() => setForm(branding), [branding]);

  function update<K extends keyof Branding>(key: K, value: Branding[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    const parsed = brandingSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the branding values and try again.");
      setSaving(false);
      return;
    }
    try {
      await saveMutation.mutateAsync(parsed.data);
      setNotice("Branding saved and applied across the apps.");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to save branding.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div class="max-w-3xl space-y-6">
      <PageHeading title="Branding" />
      <AdminCard>
        <p class="mb-6 text-sm leading-6 text-slate-600">
          Set the name, colors, and logo shown throughout the app.
        </p>
        <form class="space-y-5" onSubmit={(event) => void handleSubmit(event)}>
          <label class="block space-y-2 font-medium">
            <span>
              Pantry name
              <RequiredIndicator />
            </span>
            <input
              class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
              maxLength={80}
              onInput={(event) => update("pantryName", event.currentTarget.value)}
              required
              value={form.pantryName}
            />
          </label>

          <div class="grid gap-5 sm:grid-cols-2">
            <ColorField
              label="Primary color"
              onChange={(value) => update("primaryColor", value)}
              value={form.primaryColor}
            />
            <ColorField
              label="Secondary color"
              onChange={(value) => update("secondaryColor", value)}
              value={form.secondaryColor}
            />
          </div>

          <label class="block space-y-2 font-medium">
            <span>Logo URL</span>
            <input
              class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
              maxLength={2048}
              onInput={(event) => update("logoUrl", event.currentTarget.value)}
              placeholder="https://example.org/logo.png"
              type="url"
              value={form.logoUrl}
            />
            <span class="block text-sm font-normal text-slate-500">
              Use a public HTTP or HTTPS image URL. Leave blank to show the pantry name without a
              logo.
            </span>
          </label>

          <div
            class="flex min-h-24 items-center justify-between gap-5 rounded-xl border-2 bg-slate-50 p-4"
            style={{ borderColor: form.secondaryColor }}
          >
            <div class="min-w-0">
              <p class="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Preview
              </p>
              <div class="flex min-w-0 items-center gap-3">
                {form.logoUrl && (
                  <img
                    alt=""
                    class="h-12 w-12 shrink-0 rounded object-contain"
                    src={form.logoUrl}
                  />
                )}
                <span
                  class="truncate text-lg font-bold"
                  style={{
                    color: `light-dark(${form.secondaryColor}, color-mix(in srgb, ${form.secondaryColor}, white 58%))`,
                  }}
                >
                  {form.pantryName || "Pantry name"}
                </span>
              </div>
            </div>
            <span
              class="shrink-0 rounded-lg px-4 py-2 font-semibold text-white"
              style={{ backgroundColor: form.primaryColor }}
            >
              Primary
            </span>
          </div>

          {error && (
            <Notice tone="warning" role="alert">
              <ErrorContent error={error} />
            </Notice>
          )}
          {notice && <Notice>{notice}</Notice>}
          <Button variant="primary" disabled={saving || saveMutation.isPending} type="submit">
            {saving || saveMutation.isPending ? "Saving…" : "Save branding"}
          </Button>
        </form>
      </AdminCard>
    </div>
  );
}

function ColorField({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <label class="block space-y-2 font-medium">
      <span>{label}</span>
      <span class="flex min-h-11 items-center gap-3 rounded-lg border border-slate-300 px-3">
        <input
          aria-label={`${label} picker`}
          class="h-8 w-10 cursor-pointer border-0 bg-transparent p-0"
          onInput={(event) => onChange(event.currentTarget.value)}
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#000000"}
        />
        <input
          aria-label={`${label} hex value`}
          class="min-w-0 flex-1 border-0 p-0 font-mono font-normal outline-none"
          maxLength={7}
          onInput={(event) => onChange(event.currentTarget.value)}
          pattern="^#[0-9a-fA-F]{6}$"
          value={value}
        />
      </span>
    </label>
  );
}
