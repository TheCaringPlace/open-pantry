import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import { route } from "preact-router";
import { Notice, Button } from "@thecaringplace/open-pantry-ui";
import type { ServiceCategory } from "@thecaringplace/open-pantry-contracts";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { AdminCard } from "../components/AdminCard.js";
import { DangerZone } from "../components/DangerZone.js";
import { PageHeading } from "../components/PageHeading.js";
import { TextField } from "../components/TextField.js";
import {
  createServiceCategory,
  deleteServiceCategory,
  getServiceCategory,
  updateServiceCategory,
} from "./api.js";

type CategoryFormValues = Pick<
  ServiceCategory,
  "name" | "times" | "per" | "periodUnit" | "recordBy" | "requirements" | "customFields"
>;

const emptyCategory: CategoryFormValues = {
  name: "",
  times: 1,
  per: 2,
  periodUnit: "week",
  recordBy: "household",
  requirements: {},
  customFields: {},
};

const requirementOptions = [
  { key: "photoId", label: "Photo ID" },
  { key: "proofOfAddress", label: "Proof of address" },
  { key: "signature", label: "Signature" },
] as const;

export default function ServiceCategoryFormPage({ categoryId }: { categoryId?: string }) {
  const isEditing = categoryId !== undefined;
  const [category, setCategory] = useState<CategoryFormValues>(emptyCategory);
  const [loadedCategory, setLoadedCategory] = useState<ServiceCategory | null>(null);
  const [loading, setLoading] = useState(isEditing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!categoryId) {
      return () => {
        active = false;
      };
    }
    void getServiceCategory(categoryId)
      .then((result) => {
        if (active) {
          setLoadedCategory(result);
          setCategory({
            name: result.name,
            times: result.times,
            per: result.per,
            periodUnit: result.periodUnit,
            recordBy: result.recordBy,
            requirements: result.requirements,
            customFields: result.customFields,
          });
        }
        return undefined;
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Unable to load this category.");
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
  }, [categoryId]);

  function updateField<K extends keyof CategoryFormValues>(key: K, value: CategoryFormValues[K]) {
    setCategory((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: JSX.TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (categoryId) {
        await updateServiceCategory(categoryId, category);
      } else {
        await createServiceCategory(category);
      }
      route("/portal/service-categories");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save this category.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!categoryId || !window.confirm(`Delete ${category.name}? This cannot be undone.`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteServiceCategory(categoryId);
      route("/portal/service-categories");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to delete this category.");
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeading title={isEditing ? "Edit service category" : "Add service category"} />
      <AdminCard class="max-w-3xl space-y-6">
        <a
          class="text-sm font-semibold text-brand-primary hover:underline"
          href="/portal/service-categories"
        >
          ← All service categories
        </a>
        {error && (
          <Notice role="alert" tone="warning">
            {error}
          </Notice>
        )}
        {loading ? (
          <p class="text-slate-500">Loading service category…</p>
        ) : (
          <div class="space-y-7">
            <form class="space-y-5" onSubmit={(event) => void handleSubmit(event)}>
              <div>
                <h2 class="text-xl font-semibold text-slate-900">Category settings</h2>
                <p class="mt-1 text-sm text-slate-600">
                  Define how often this category may be used and what documentation is required.
                </p>
              </div>
              <TextField
                label="Name"
                onValueChange={(value) => updateField("name", value)}
                required
                value={category.name}
              />
              <fieldset class="space-y-2">
                <legend class="text-sm font-semibold text-slate-700">Frequency limit</legend>
                <div class="grid gap-3 sm:grid-cols-[1fr_auto_1fr_1fr] sm:items-end">
                  <TextField
                    label="Times"
                    min={1}
                    onValueChange={(value) => updateField("times", Number(value))}
                    required
                    type="number"
                    value={category.times}
                  />
                  <span class="pb-3 text-sm text-slate-600">per</span>
                  <TextField
                    label="Period count"
                    min={1}
                    onValueChange={(value) => updateField("per", Number(value))}
                    required
                    type="number"
                    value={category.per}
                  />
                  <label class="block space-y-1.5">
                    <span class="text-sm font-semibold text-slate-700">Period unit</span>
                    <select
                      class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      onChange={(event) => {
                        const { value } = event.currentTarget;
                        if (isPeriodUnit(value)) {
                          updateField("periodUnit", value);
                        }
                      }}
                      value={category.periodUnit}
                    >
                      <option value="day">Day(s)</option>
                      <option value="week">Week(s)</option>
                      <option value="month">Month(s)</option>
                      <option value="year">Year(s)</option>
                    </select>
                  </label>
                </div>
              </fieldset>
              <label class="block space-y-1.5">
                <span class="text-sm font-semibold text-slate-700">Track eligibility by</span>
                <select
                  class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  onChange={(event) => {
                    const { value } = event.currentTarget;
                    if (isRecordBy(value)) {
                      updateField("recordBy", value);
                    }
                  }}
                  value={category.recordBy}
                >
                  <option value="household">Household</option>
                  <option value="client">Client</option>
                </select>
              </label>
              <fieldset class="space-y-3">
                <legend class="text-sm font-semibold text-slate-700">Required documentation</legend>
                <div class="grid gap-3 sm:grid-cols-2">
                  {requirementOptions.map(({ key, label }) => (
                    <label
                      class="flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-3"
                      key={key}
                    >
                      <input
                        checked={category.requirements[key] ?? false}
                        onChange={(event) =>
                          updateField("requirements", {
                            ...category.requirements,
                            [key]: event.currentTarget.checked,
                          })
                        }
                        type="checkbox"
                      />
                      <span class="text-sm text-slate-700">{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <Button variant="primary" disabled={busy} type="submit">
                {busy ? "Saving…" : isEditing ? "Save changes" : "Add service category"}
              </Button>
            </form>
            {loadedCategory && <AuditMetadata audit={loadedCategory} />}
          </div>
        )}
      </AdminCard>
      {categoryId && loadedCategory && (
        <DangerZone
          buttonLabel="Delete service category"
          className="mt-6 max-w-3xl"
          description="Deleting a category that is still in use may be prevented."
          disabled={busy}
          onDelete={() => void handleDelete()}
        />
      )}
    </>
  );
}

function isPeriodUnit(value: string): value is CategoryFormValues["periodUnit"] {
  return value === "day" || value === "week" || value === "month" || value === "year";
}

function isRecordBy(value: string): value is CategoryFormValues["recordBy"] {
  return value === "client" || value === "household";
}
