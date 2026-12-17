import { Plus, Trash2 } from "lucide-preact";
import { useToast } from "../components/ToastProvider.js";
import type { TargetedEvent } from "preact";
import { useEffect, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import {
  defaultIncomeBandSettings,
  incomeBandSettingsSchema,
  supportedCurrencies,
  supportedCurrencyCodeSchema,
  type IncomeBand,
  type IncomeBandSettings,
} from "@thecaringplace/open-pantry-contracts";
import { ErrorContent, Notice, Button, RequiredIndicator } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import { useRecentItem } from "../home/useRecentItem.js";
import { currencySymbol, type CurrencyCode } from "../shared/currency.js";
import { getIncomeBandSettings, previewHudIncomeBands, saveIncomeBandSettings } from "./api.js";
import { HudSyncCard } from "./HudSyncCard.js";

export default function IncomeBandsPage() {
  useRecentItem({ type: "page", link: "/portal/income-bands" });
  const [settings, setSettings] = useState<IncomeBandSettings>(defaultIncomeBandSettings);
  const [maxHouseholdSizeDraft, setMaxHouseholdSizeDraft] = useState(
    String(defaultIncomeBandSettings.maxHouseholdSize),
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hudYear, setHudYear] = useState<number | null>(null);
  const [error, setError] = useState<string | Error | null>(null);
  const showToast = useToast();
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({
    queryKey: ["income-band-settings"],
    queryFn: getIncomeBandSettings,
  });
  const loadHudMutation = useMutation({
    mutationFn: previewHudIncomeBands,
    onSuccess: ({ year, settings: draft }) => {
      setSettings(draft);
      setMaxHouseholdSizeDraft(String(draft.maxHouseholdSize));
      setHudYear(year);
      setError(null);
    },
  });
  const formBusy = saving || loadHudMutation.isPending;
  const saveMutation = useMutation({
    mutationFn: saveIncomeBandSettings,
    onSuccess: async (saved) => {
      queryClient.setQueryData(["income-band-settings"], saved);
      await queryClient.invalidateQueries({ queryKey: ["income-band-settings"] });
    },
  });

  useEffect(() => {
    if (settingsQuery.data && loading) {
      setSettings(settingsQuery.data);
      setMaxHouseholdSizeDraft(String(settingsQuery.data.maxHouseholdSize));
      setLoading(false);
    }
    if (settingsQuery.isError) {
      setError(
        settingsQuery.error instanceof Error ? settingsQuery.error : "Unable to load income bands.",
      );
      setLoading(false);
    }
  }, [loading, settingsQuery.data, settingsQuery.error, settingsQuery.isError]);

  function updateBand(index: number, patch: Partial<IncomeBand>) {
    setSettings((current) => ({
      ...current,
      bands: current.bands.map((band, item) => (item === index ? { ...band, ...patch } : band)),
    }));
  }

  function updateBandLimit(bandIndex: number, sizeIndex: number, value: number) {
    setSettings((current) => ({
      ...current,
      bands: current.bands.map((band, index) =>
        index === bandIndex
          ? {
              ...band,
              annualIncomeLimits: band.annualIncomeLimits.map((amount, item) =>
                item === sizeIndex ? value : amount,
              ),
            }
          : band,
      ),
    }));
  }

  function updateMaxHouseholdSize(value: number) {
    setMaxHouseholdSizeDraft(String(value));
    setSettings((current) => resizeHouseholdLimits(current, value));
  }

  function addBand() {
    setSettings((current) => {
      const previous = current.bands.at(-1);
      return {
        ...current,
        bands: [
          ...current.bands,
          {
            id: `band-${crypto.randomUUID()}`,
            label: "",
            annualIncomeLimits: Array.from({ length: current.maxHouseholdSize }, (_, index) => {
              const priorLimit = previous?.annualIncomeLimits[index];
              return priorLimit === undefined ? 0 : priorLimit + 1;
            }),
          },
        ],
      };
    });
  }

  async function handleSubmit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    if (formBusy) {
      return;
    }
    setError(null);
    const maxHouseholdSize =
      maxHouseholdSizeDraft.trim() === "" ? 8 : Number(maxHouseholdSizeDraft);
    if (!Number.isInteger(maxHouseholdSize) || maxHouseholdSize < 1 || maxHouseholdSize > 100) {
      setError("Maximum household size must be between 1 and 100.");
      return;
    }
    const parsed = incomeBandSettingsSchema.safeParse(
      resizeHouseholdLimits(settings, maxHouseholdSize),
    );
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the income band settings.");
      return;
    }
    setSaving(true);
    try {
      const saved = await saveMutation.mutateAsync(parsed.data);
      setSettings(saved);
      setMaxHouseholdSizeDraft(String(saved.maxHouseholdSize));
      setHudYear(null);
      showToast("Income bands saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to save income bands.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div class="max-w-6xl space-y-4">
      <PageHeading title="Income bands" />
      {!loading && settingsQuery.data && (
        <HudSyncCard
          savedRegion={settingsQuery.data.hudRegion}
          saving={saving}
          loading={loadHudMutation.isPending}
          loadError={loadHudMutation.error}
          onLoad={loadHudMutation.mutate}
          onRegionChange={loadHudMutation.reset}
        />
      )}
      {error && (
        <Notice role="alert" tone="warning">
          <ErrorContent error={error} />
        </Notice>
      )}
      {loading ? (
        <p class="text-slate-500">Loading…</p>
      ) : (
        <form class="space-y-3" onSubmit={(event) => void handleSubmit(event)}>
          <AdminCard class="space-y-3 !p-3 sm:!p-4" inert={formBusy}>
            <output class="block text-sm text-slate-600 empty:hidden">
              {hudYear !== null &&
                `Loaded FY ${hudYear} HUD limits for ${settings.hudRegion?.name}. Review the values, then select Save to update income bands and refresh household classifications.`}
            </output>
            <div class="flex flex-wrap items-end gap-3">
              <label class="block w-48 space-y-1 text-sm font-medium">
                <span>Currency</span>
                <select
                  class="h-9 w-full rounded-lg border border-slate-300 px-2"
                  onChange={(event) => {
                    const parsed = supportedCurrencyCodeSchema.safeParse(event.currentTarget.value);
                    setSettings((current) => ({
                      ...current,
                      currency: parsed.success ? parsed.data : "USD",
                    }));
                  }}
                  value={settings.currency}
                >
                  {supportedCurrencies.map(({ code, currency }) => (
                    <option key={code} value={code}>
                      {currency} ({code})
                    </option>
                  ))}
                </select>
              </label>
              <label class="block w-44 space-y-1 text-sm font-medium">
                <span>Maximum household size</span>
                <input
                  class="h-9 w-full rounded-lg border border-slate-300 px-2"
                  min="1"
                  max="100"
                  onInput={(event) => setMaxHouseholdSizeDraft(event.currentTarget.value)}
                  onBlur={() => {
                    const value =
                      maxHouseholdSizeDraft.trim() === "" ? 8 : Number(maxHouseholdSizeDraft);
                    if (Number.isInteger(value) && value > 0 && value <= 100) {
                      updateMaxHouseholdSize(value);
                    } else {
                      setMaxHouseholdSizeDraft(String(settings.maxHouseholdSize));
                    }
                  }}
                  type="number"
                  value={maxHouseholdSizeDraft}
                />
              </label>
              <a
                class="pb-2 text-sm font-medium text-brand-primary underline underline-offset-2"
                href="https://www.huduser.gov/portal/datasets/il.html"
                rel="noreferrer"
                target="_blank"
              >
                HUD reference
              </a>
            </div>
            {settings.maxHouseholdSize > 0 && (
              <div class="relative overflow-x-auto">
                <table class="w-full min-w-max border-collapse text-left text-sm">
                  <thead>
                    <tr class="bg-slate-100">
                      <th class="min-w-36 border border-slate-300" scope="col">
                        <span class="sr-only">Income limit category</span>
                      </th>
                      {Array.from({ length: settings.maxHouseholdSize }, (_, index) => (
                        <th
                          class="min-w-24 border border-slate-300 p-1.5 text-center font-semibold"
                          key={index}
                        >
                          {index + 1}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {settings.bands.map((band, bandIndex) => (
                      <tr key={band.id}>
                        <th class="border border-slate-300 p-1.5 align-middle font-medium">
                          <div class="flex items-center gap-1.5">
                            <label class="sr-only" htmlFor={`income-band-${band.id}`}>
                              Income limit category
                            </label>
                            <input
                              class="h-8 min-w-0 flex-1 rounded-md border border-slate-300 px-1.5 text-sm"
                              id={`income-band-${band.id}`}
                              maxLength={120}
                              onInput={(event) =>
                                updateBand(bandIndex, { label: event.currentTarget.value })
                              }
                              placeholder="Category"
                              required
                              value={band.label}
                            />
                            <Button
                              variant="danger-outline"
                              size="compact-icon"
                              class="!h-8 !w-8 !min-h-8 !min-w-8 !p-1"
                              aria-label={`Remove ${band.label || `band ${bandIndex + 1}`}`}
                              onClick={() =>
                                setSettings((current) => ({
                                  ...current,
                                  bands: current.bands.filter((_, index) => index !== bandIndex),
                                }))
                              }
                              type="button"
                            >
                              <Trash2 aria-hidden="true" size={16} />
                            </Button>
                          </div>
                        </th>
                        {Array.from({ length: settings.maxHouseholdSize }, (_, sizeIndex) => (
                          <td class="border border-slate-300 p-1" key={sizeIndex}>
                            <MoneyInput
                              currency={settings.currency}
                              label={`${band.label || `Band ${bandIndex + 1}`}, household size ${sizeIndex + 1}`}
                              onValue={(value) => {
                                if (value !== null) {
                                  updateBandLimit(bandIndex, sizeIndex, value);
                                }
                              }}
                              value={band.annualIncomeLimits[sizeIndex] ?? 0}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {settings.bands.length === 0 && (
              <p class="text-sm text-slate-600">No income bands are configured.</p>
            )}
            <Button variant="secondary" size="standard" onClick={addBand} type="button">
              <Plus aria-hidden="true" size={18} />
              Add category
            </Button>
          </AdminCard>
          <Button variant="primary" size="standard" disabled={formBusy} type="submit">
            {saving ? "Saving…" : "Save"}
          </Button>
        </form>
      )}
    </div>
  );
}

function MoneyInput({
  currency,
  label,
  value,
  onValue,
}: {
  currency: CurrencyCode;
  label: string;
  value: number;
  onValue: (value: number | null) => void;
}) {
  return (
    <label class="block text-sm font-medium">
      <span class="sr-only">
        {label}
        <RequiredIndicator />
      </span>
      <div class="relative">
        <span
          aria-hidden="true"
          class="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-xs text-slate-500"
        >
          {currencySymbol(currency)}
        </span>
        <input
          class="h-8 w-full rounded-md border border-slate-300 pl-6 pr-1.5 text-sm tabular-nums"
          min="0"
          onInput={(event) => {
            const text = event.currentTarget.value;
            onValue(text === "" ? null : Number(text));
          }}
          required
          step="any"
          type="number"
          value={String(value)}
        />
      </div>
    </label>
  );
}

function resizeHouseholdLimits(current: IncomeBandSettings, value: number): IncomeBandSettings {
  return {
    ...current,
    maxHouseholdSize: value,
    bands: current.bands.map((band) => {
      const limits = band.annualIncomeLimits.slice(0, value);
      while (limits.length < value) {
        limits.push((limits.at(-1) ?? 0) + 1);
      }
      return { ...band, annualIncomeLimits: limits };
    }),
  };
}
