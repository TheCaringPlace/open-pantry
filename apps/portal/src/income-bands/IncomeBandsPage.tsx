import { AdminCard } from "../components/AdminCard.js";
import type { TargetedEvent } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Plus, Trash2 } from "lucide-preact";
import {
  defaultIncomeBandSettings,
  incomeBandSettingsSchema,
  supportedCurrencies,
  type IncomeBand,
  type IncomeBandSettings,
} from "@thecaringplace/open-pantry-contracts";
import { Notice, Button, RequiredIndicator } from "@thecaringplace/open-pantry-ui";
import { useRecentItem } from "../home/useRecentItem.js";
import { PageHeading } from "../components/PageHeading.js";
import { currencySymbol, type CurrencyCode } from "../shared/currency.js";
import { getIncomeBandSettings, saveIncomeBandSettings } from "./api.js";

export default function IncomeBandsPage() {
  useRecentItem({ type: "page", link: "/portal/income-bands" });
  const [settings, setSettings] = useState<IncomeBandSettings>(defaultIncomeBandSettings);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getIncomeBandSettings()
      .then((loaded) => {
        if (active) {
          setSettings(loaded);
        }
        return loaded;
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Unable to load income bands.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  function updateBand(index: number, patch: Partial<IncomeBand>) {
    setSettings((current) => ({
      ...current,
      bands: current.bands.map((band, item) => (item === index ? { ...band, ...patch } : band)),
    }));
  }

  function updateGuideline(index: number, value: number) {
    setSettings((current) => ({
      ...current,
      annualGuidelines: {
        ...current.annualGuidelines,
        householdSizes1To8: current.annualGuidelines.householdSizes1To8.map((amount, item) =>
          item === index ? value : amount,
        ),
      },
    }));
  }

  async function handleSubmit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    const parsed = incomeBandSettingsSchema.safeParse(settings);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the guideline and percentage ranges.");
      setSaving(false);
      return;
    }
    try {
      const saved = await saveIncomeBandSettings(parsed.data);
      setSettings(saved);
      setNotice("Guidelines and income bands saved. Household bands have been recalculated.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save income bands.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div class="max-w-4xl space-y-6">
      <PageHeading title="Income bands" />
      <AdminCard class="space-y-2">
        <h2 class="text-lg font-semibold text-slate-900">Federal poverty guidelines</h2>
        <p class="text-sm text-slate-600">
          Enter annual amounts in {settings.currency}. The default amounts are based on the 2026 HHS
          guidelines for the 48 contiguous states. For households over 8 members, the
          additional-member amount is added for each person beyond 8.
        </p>
        <p class="text-sm">
          <a
            class="font-medium text-brand-primary underline"
            href="https://www.fns.usda.gov/tefap/income-guidelines"
            rel="noreferrer"
            target="_blank"
          >
            USDA TEFAP income guidelines
          </a>
          <span class="text-slate-600">
            {" "}
            (state-set eligibility standards based on HHS guidelines)
          </span>
        </p>
      </AdminCard>
      {loading ? (
        <p class="text-slate-500">Loading income bands…</p>
      ) : (
        <form class="space-y-6" onSubmit={(event) => void handleSubmit(event)}>
          <AdminCard class="space-y-5">
            <label class="block w-full space-y-1.5 text-sm font-medium">
              <span>
                Currency
                <RequiredIndicator />
              </span>
              <select
                class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                onChange={(event) => {
                  const currency = supportedCurrencies.find(
                    ({ code }) => code === event.currentTarget.value,
                  );
                  if (currency) {
                    setSettings((current) => ({ ...current, currency: currency.code }));
                  }
                }}
                required
                value={settings.currency}
              >
                {supportedCurrencies.map(({ code, currency }) => (
                  <option key={code} value={code}>
                    {code} — {currency}
                  </option>
                ))}
              </select>
            </label>
            <div class="grid gap-4">
              {settings.annualGuidelines.householdSizes1To8.map((amount, index) => (
                <MoneyInput
                  currency={settings.currency}
                  key={index}
                  label={`${index + 1} ${index === 0 ? "member" : "members"} / year`}
                  onValue={(value) => {
                    if (value !== null) {
                      updateGuideline(index, value);
                    }
                  }}
                  value={amount}
                />
              ))}
              <MoneyInput
                currency={settings.currency}
                label="Each additional member / year (over 8)"
                onValue={(value) => {
                  if (value !== null) {
                    setSettings((current) => ({
                      ...current,
                      annualGuidelines: {
                        ...current.annualGuidelines,
                        additionalMember: value,
                      },
                    }));
                  }
                }}
                value={settings.annualGuidelines.additionalMember}
              />
            </div>
          </AdminCard>
          <AdminCard class="space-y-5">
            <div>
              <h2 class="text-lg font-semibold text-slate-900">Named percentage bands</h2>
              <p class="mt-1 text-sm text-slate-600">
                Household income is compared with the guideline for its household size. Each band
                includes its minimum and excludes its maximum; gaps leave households unbanded.
                Saving recalculates existing household bands.
              </p>
            </div>
            {settings.bands.length === 0 ? (
              <p class="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600">
                No percentage bands are configured. Add the categories approved for your pantry;
                households remain unbanded until a matching range is added.
              </p>
            ) : (
              <div class="space-y-4">
                {settings.bands.map((band, index) => (
                  <fieldset
                    class="grid items-end gap-4 rounded-lg border border-slate-200 p-4 sm:grid-cols-[1.2fr_1fr_1fr_auto]"
                    key={band.id}
                  >
                    <legend class="sr-only">Income band {index + 1}</legend>
                    <label class="block space-y-1.5 text-sm font-medium">
                      <span>
                        Band name
                        <RequiredIndicator />
                      </span>
                      <input
                        class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                        maxLength={120}
                        onInput={(event) => updateBand(index, { label: event.currentTarget.value })}
                        required
                        value={band.label}
                      />
                    </label>
                    <PercentInput
                      label="Minimum % (inclusive)"
                      onValue={(value) => {
                        if (value !== null) {
                          updateBand(index, { minPercent: value });
                        }
                      }}
                      value={band.minPercent}
                    />
                    <PercentInput
                      label="Maximum % (exclusive)"
                      onValue={(value) => updateBand(index, { maxPercent: value })}
                      value={band.maxPercent}
                      allowNoMaximum
                    />
                    <Button
                      variant="danger-outline"
                      size="icon"
                      aria-label={`Remove ${band.label} income band`}
                      class="self-end"
                      onClick={() =>
                        setSettings((current) => ({
                          ...current,
                          bands: current.bands.filter((_, item) => item !== index),
                        }))
                      }
                      type="button"
                    >
                      <Trash2 aria-hidden="true" size={18} />
                    </Button>
                  </fieldset>
                ))}
              </div>
            )}
            <Button
              variant="secondary"
              size="icon"
              aria-label="Add percentage band"
              onClick={() =>
                setSettings((current) => ({
                  ...current,
                  bands: [
                    ...current.bands,
                    {
                      id: `band-${crypto.randomUUID()}`,
                      label: "",
                      minPercent: 0,
                      maxPercent: null,
                    },
                  ],
                }))
              }
              type="button"
            >
              <Plus aria-hidden="true" size={18} />
            </Button>
          </AdminCard>
          {error && (
            <Notice role="alert" tone="warning">
              {error}
            </Notice>
          )}
          {notice && <Notice>{notice}</Notice>}
          <Button
            variant="primary"
            size="standard"

            disabled={saving}
            type="submit"
          >
            {saving ? "Saving…" : "Save guidelines and bands"}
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
    <label class="block space-y-1.5 text-sm font-medium">
      <span>
        {label}
        <RequiredIndicator />
      </span>
      <div class="relative">
        <span
          aria-hidden="true"
          class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
        >
          {currencySymbol(currency)}
        </span>
        <input
          class="min-h-11 w-full rounded-lg border border-slate-300 px-3 pl-14"
          min="1"
          onInput={(event) => {
            const text = event.currentTarget.value;
            onValue(text === "" ? null : Number(text));
          }}
          required
          step="1"
          type="number"
          value={String(value)}
        />
      </div>
    </label>
  );
}

function PercentInput({
  label,
  value,
  onValue,
  allowNoMaximum = false,
}: {
  label: string;
  value: number | null;
  onValue: (value: number | null) => void;
  allowNoMaximum?: boolean;
}) {
  return (
    <label class="block space-y-1.5 text-sm font-medium">
      <span>
        {label}
        {!allowNoMaximum && <RequiredIndicator />}
      </span>
      <input
        class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
        min="0"
        onInput={(event) => {
          const text = event.currentTarget.value;
          onValue(allowNoMaximum && text === "" ? null : Number(text));
        }}
        placeholder={allowNoMaximum ? "No limit" : undefined}
        required={!allowNoMaximum}
        step="0.01"
        type="number"
        value={value === null ? "" : String(value)}
      />
    </label>
  );
}
