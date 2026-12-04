import { AdminCard } from "../components/AdminCard.js";
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import { route } from "preact-router";
import { Notice, Button } from "@thecaringplace/open-pantry-ui";
import {
  calculateMonthlyTotal,
  findIncomeBand,
  householdDetailsSchema,
  type Household,
  type IncomeBandSettings,
} from "@thecaringplace/open-pantry-contracts";
import type { z } from "zod";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { DangerZone } from "../components/DangerZone.js";
import { PageHeading } from "../components/PageHeading.js";
import { currencySymbol, formatCurrency, type CurrencyCode } from "../shared/currency.js";
import type { FormField } from "../fields/api.js";
import { ConfiguredCustomFields, ConfiguredFieldRenderer } from "../fields/ConfiguredFields.js";
import { useFormFields } from "../fields/useFormFields.js";
import { getIncomeBandSettings } from "../income-bands/api.js";
import HouseholdPeopleList from "./HouseholdPeopleList.js";
import {
  createHousehold,
  deleteHousehold,
  getHousehold,
  updateHousehold,
} from "../households/api.js";

type HouseholdFormValues = z.output<typeof householdDetailsSchema>;

const emptyHousehold: HouseholdFormValues = {
  displayName: "",
  homeless: false,
  address1: null,
  address2: null,
  city: null,
  region: null,
  postalCode: null,
  totalIndividuals: 1,
  county: null,
  phone: null,
  income: [
    { label: "salary", amount: 0 },
    { label: "tanf_afdc", amount: 0 },
    { label: "food_stamps", amount: 0 },
    { label: "ssi", amount: 0 },
    { label: "medicaid", amount: 0 },
    { label: "other", amount: 0 },
  ],
  expense: [
    { label: "housing", amount: 0 },
    { label: "utilities", amount: 0 },
    { label: "medical", amount: 0 },
    { label: "insurance", amount: 0 },
    { label: "cable", amount: 0 },
    { label: "other", amount: 0 },
  ],
  customFields: {},
};

export default function HouseholdFormPage({ householdId }: { householdId?: string }) {
  const {
    fields,
    fieldsByKey,
    loading: fieldsLoading,
    error: fieldsError,
  } = useFormFields("household");
  const isEditing = householdId !== undefined;
  const [household, setHousehold] = useState<HouseholdFormValues>(emptyHousehold);
  const [loadedHousehold, setLoadedHousehold] = useState<Household | null>(null);
  const [incomeBandSettings, setIncomeBandSettings] = useState<IncomeBandSettings | null>(null);
  const [incomeBandSettingsError, setIncomeBandSettingsError] = useState<string | null>(null);
  const [incomeBandSettingsLoading, setIncomeBandSettingsLoading] = useState(true);
  const [loading, setLoading] = useState(isEditing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"edit" | "clients">("edit");

  useEffect(() => {
    let active = true;
    void getIncomeBandSettings()
      .then((settings) => {
        if (active) {
          setIncomeBandSettings(settings);
          setIncomeBandSettingsError(null);
        }
        return settings;
      })
      .catch((reason: unknown) => {
        if (active) {
          setIncomeBandSettingsError(
            reason instanceof Error ? reason.message : "Unable to load income band settings.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setIncomeBandSettingsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setHousehold((current) => ({
      ...current,
      income: ensureConfiguredCategories(current.income, fieldsByKey.get("income")?.options ?? []),
      expense: ensureConfiguredCategories(
        current.expense,
        fieldsByKey.get("expense")?.options ?? [],
      ),
    }));
  }, [fieldsByKey]);

  useEffect(() => {
    let active = true;
    setActiveTab("edit");
    if (householdId) {
      setLoading(true);
      setLoadedHousehold(null);
      void getHousehold(householdId)
        .then((loaded) => {
          if (active) {
            setLoadedHousehold(loaded);
            setHousehold(householdDetailsSchema.parse(loaded));
          }
          return undefined;
        })
        .catch((reason: unknown) => {
          if (active) {
            setError(reason instanceof Error ? reason.message : "Unable to load this household.");
          }
        })
        .finally(() => {
          if (active) {
            setLoading(false);
          }
        });
    }
    return () => {
      active = false;
    };
  }, [householdId]);

  function updateField<K extends keyof HouseholdFormValues>(key: K, value: HouseholdFormValues[K]) {
    setHousehold((current) => ({ ...current, [key]: value }));
  }

  const incomeField = fieldsByKey.get("income");
  const expenseField = fieldsByKey.get("expense");
  const currency = incomeBandSettings?.currency ?? "USD";
  const incomeTotal = calculateMonthlyTotal(household.income.map(({ amount }) => amount));
  const expenseTotal = calculateMonthlyTotal(household.expense.map(({ amount }) => amount));
  const incomeBand = incomeBandSettings
    ? findIncomeBand(incomeTotal, household.totalIndividuals, incomeBandSettings)
    : null;

  async function handleSubmit(event: JSX.TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (householdId) {
        await updateHousehold(householdId, household);
      } else {
        await createHousehold(household);
      }
      route("/portal/households");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save this household.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (
      !householdId ||
      !window.confirm(`Delete ${household.displayName}? This cannot be undone.`)
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteHousehold(householdId);
      route("/portal/households");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to delete this household.");
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeading title={isEditing ? "Manage household" : "Add household"} />
      <div class="space-y-6">
        <a
          class="text-sm font-semibold text-brand-primary hover:underline"
          href="/portal/households"
        >
          ← All households
        </a>
        {(error || fieldsError) && (
          <Notice role="alert" tone="warning">
            {error ?? fieldsError}
          </Notice>
        )}
        {incomeBandSettingsError && (
          <Notice role="alert" tone="warning">
            Currency settings could not be loaded. Saving is disabled to avoid recording amounts in
            the wrong currency. {incomeBandSettingsError}
          </Notice>
        )}
        {loading || fieldsLoading || incomeBandSettingsLoading ? (
          <p class="text-slate-500">Loading household…</p>
        ) : (
          <>
            {isEditing && loadedHousehold && (
              <div aria-label="Household sections" class="border-b border-slate-200" role="tablist">
                <Button
                  variant="tab"
                  aria-controls="household-edit-panel"
                  aria-selected={activeTab === "edit"}

                  id="household-edit-tab"
                  onClick={() => setActiveTab("edit")}
                  role="tab"
                  type="button"
                >
                  Edit household
                </Button>
                <Button
                  variant="tab"
                  aria-controls="household-clients-panel"
                  aria-selected={activeTab === "clients"}

                  id="household-clients-tab"
                  onClick={() => setActiveTab("clients")}
                  role="tab"
                  type="button"
                >
                  Clients
                </Button>
              </div>
            )}
            <div
              aria-labelledby={isEditing && loadedHousehold ? "household-edit-tab" : undefined}
              hidden={Boolean(isEditing && loadedHousehold && activeTab !== "edit")}
              id={isEditing && loadedHousehold ? "household-edit-panel" : undefined}
              role={isEditing && loadedHousehold ? "tabpanel" : undefined}
            >
              <AdminCard class="max-w-5xl">
                <form class="space-y-6" onSubmit={(event) => void handleSubmit(event)}>
                  <ConfiguredFieldRenderer
                    field={fieldsByKey.get("displayName")}
                    value={household.displayName}
                    onChange={(value) =>
                      updateField("displayName", typeof value === "string" ? value : "")
                    }
                  />
                  <ConfiguredFieldRenderer
                    field={fieldsByKey.get("homeless")}
                    value={household.homeless}
                    onChange={(value) => updateField("homeless", value === true)}
                  />
                  <div class="grid gap-3 sm:grid-cols-2">
                    <ConfiguredFieldRenderer
                      field={fieldsByKey.get("totalIndividuals")}
                      value={household.totalIndividuals}
                      onChange={(value) =>
                        updateField("totalIndividuals", typeof value === "number" ? value : 1)
                      }
                    />
                    <ConfiguredFieldRenderer
                      field={fieldsByKey.get("county")}
                      value={household.county}
                      onChange={(value) =>
                        updateField("county", typeof value === "string" ? value : null)
                      }
                    />
                    <ConfiguredFieldRenderer
                      field={fieldsByKey.get("phone")}
                      value={household.phone}
                      onChange={(value) =>
                        updateField("phone", typeof value === "string" ? value : null)
                      }
                    />
                  </div>
                  {["address1", "address2", "city", "region", "postalCode"].some(
                    (key) => fieldsByKey.get(key)?.isVisible,
                  ) ? (
                    <fieldset class="space-y-3 rounded-lg border border-slate-200 p-4">
                      <legend class="px-1 font-semibold">Address</legend>
                      <ConfiguredFieldRenderer
                        field={fieldsByKey.get("address1")}
                        value={household.address1}
                        onChange={(value) =>
                          updateField("address1", typeof value === "string" ? value : null)
                        }
                      />
                      <ConfiguredFieldRenderer
                        field={fieldsByKey.get("address2")}
                        value={household.address2}
                        onChange={(value) =>
                          updateField("address2", typeof value === "string" ? value : null)
                        }
                      />
                      <div class="grid gap-3 sm:grid-cols-3">
                        <ConfiguredFieldRenderer
                          field={fieldsByKey.get("city")}
                          value={household.city}
                          onChange={(value) =>
                            updateField("city", typeof value === "string" ? value : null)
                          }
                        />
                        <ConfiguredFieldRenderer
                          field={fieldsByKey.get("region")}
                          value={household.region}
                          onChange={(value) =>
                            updateField("region", typeof value === "string" ? value : null)
                          }
                        />
                        <ConfiguredFieldRenderer
                          field={fieldsByKey.get("postalCode")}
                          value={household.postalCode}
                          onChange={(value) =>
                            updateField("postalCode", typeof value === "string" ? value : null)
                          }
                        />
                      </div>
                    </fieldset>
                  ) : null}
                  <div class="grid gap-4 sm:grid-cols-2">
                    {incomeField?.isVisible && (
                      <IncomeExpenseFields
                        currency={currency}
                        field={incomeField}
                        values={household.income}
                        onChange={(income) => updateField("income", income)}
                      />
                    )}
                    {expenseField?.isVisible && (
                      <IncomeExpenseFields
                        currency={currency}
                        field={expenseField}
                        values={household.expense}
                        onChange={(expense) => updateField("expense", expense)}
                      />
                    )}
                  </div>
                  {(incomeField?.isVisible || expenseField?.isVisible) && (
                    <section
                      aria-label="Household income and expense totals"
                      class="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3"
                    >
                      <p class="text-sm text-slate-700">
                        <span class="block font-medium">Total monthly income</span>
                        <output class="mt-1 block text-lg font-semibold text-slate-900">
                          {formatCurrency(incomeTotal, currency)}
                        </output>
                      </p>
                      <p class="text-sm text-slate-700">
                        <span class="block font-medium">Total monthly expenses</span>
                        <output class="mt-1 block text-lg font-semibold text-slate-900">
                          {formatCurrency(expenseTotal, currency)}
                        </output>
                      </p>
                      <p class="text-sm text-slate-700">
                        <span class="block font-medium">Income band</span>
                        <output class="mt-1 block text-lg font-semibold text-slate-900">
                          {incomeBandSettingsError
                            ? "Unavailable"
                            : incomeBandSettings
                              ? (incomeBand?.label ?? "Unbanded")
                              : "Loading…"}
                        </output>
                      </p>
                    </section>
                  )}
                  <div class="grid gap-3 sm:grid-cols-2">
                    <ConfiguredCustomFields
                      fields={fields}
                      values={household.customFields}
                      onChange={(customFields) => updateField("customFields", customFields)}
                    />
                  </div>
                  <Button
                    variant="primary"
                    disabled={busy || Boolean(incomeBandSettingsError)}
                    type="submit"
                  >
                    {busy ? "Saving…" : isEditing ? "Save changes" : "Add household"}
                  </Button>
                </form>
              </AdminCard>
              {loadedHousehold && (
                <div class="mt-6 max-w-5xl">
                  <AuditMetadata audit={loadedHousehold} />
                </div>
              )}
              {householdId && (
                <DangerZone
                  buttonLabel="Delete household"
                  className="mt-6 max-w-5xl"
                  description="Households linked to clients cannot be deleted. Reassign or delete those clients first."
                  disabled={busy}
                  onDelete={() => void handleDelete()}
                />
              )}
            </div>
            {isEditing && loadedHousehold && (
              <div
                aria-labelledby="household-clients-tab"
                hidden={activeTab !== "clients"}
                id="household-clients-panel"
                role="tabpanel"
              >
                {activeTab === "clients" && householdId && (
                  <HouseholdPeopleList householdId={householdId} />
                )}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

function IncomeExpenseFields({
  currency,
  field,
  values,
  onChange,
}: {
  currency: CurrencyCode;
  field: FormField;
  values: HouseholdFormValues["income"];
  onChange: (values: HouseholdFormValues["income"]) => void;
}) {
  return (
    <fieldset class="space-y-3 rounded-lg border border-slate-200 p-4">
      <legend class="px-1 font-semibold">{field.label}</legend>
      {mergeConfiguredCategories(values, field.options).map((entry) => (
        <label class="grid items-center gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]" key={entry.value}>
          <span class="text-sm font-medium">{entry.label}</span>
          <div class="relative">
            <span
              aria-hidden="true"
              class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
            >
              {currencySymbol(currency)}
            </span>
            <input
              aria-label={`${entry.label} amount`}
              class="min-h-11 w-full rounded-lg border border-slate-300 px-3 pl-14"
              max={field.max}
              min={field.min}
              onInput={(event) => {
                const amount = Number(event.currentTarget.value);
                onChange(
                  values.map((item) => (item.label === entry.value ? { ...item, amount } : item)),
                );
              }}
              step={field.step}
              type="number"
              value={entry.amount}
            />
          </div>
        </label>
      ))}
    </fieldset>
  );
}

function ensureConfiguredCategories(
  values: HouseholdFormValues["income"],
  options: { value: string; label: string }[],
): HouseholdFormValues["income"] {
  if (options.length === 0) {
    return values;
  }
  const existing = new Map(values.map((entry) => [entry.label, entry]));
  const configured = options.map(
    (option) => existing.get(option.value) ?? { label: option.value, amount: 0 },
  );
  const configuredValues = new Set(options.map((option) => option.value));
  return [...configured, ...values.filter((entry) => !configuredValues.has(entry.label))];
}

function mergeConfiguredCategories(
  values: HouseholdFormValues["income"],
  options: { value: string; label: string }[],
) {
  const byValue = new Map(values.map((entry) => [entry.label, entry]));
  const configured = options.map((option) => ({
    value: option.value,
    label: option.label,
    amount: byValue.get(option.value)?.amount ?? 0,
  }));
  const configuredValues = new Set(options.map((option) => option.value));
  const legacy = values
    .filter((entry) => !configuredValues.has(entry.label))
    .map((entry) => ({ ...entry, value: entry.label }));
  return [...configured, ...legacy];
}
