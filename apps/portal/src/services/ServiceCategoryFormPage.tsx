import type { TargetedEvent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { route } from "preact-router";
import { ErrorContent, Notice, Button } from "@thecaringplace/open-pantry-ui";
import { useToast } from "../components/ToastProvider.js";
import {
  serviceRequirementOptions,
  type ServiceCategory,
} from "@thecaringplace/open-pantry-contracts";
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
import { useRecentItem } from "../home/useRecentItem.js";

type CategoryFormValues = Pick<
  ServiceCategory,
  "name" | "times" | "per" | "periodUnit" | "requirements" | "customFields"
>;

const emptyCategory: CategoryFormValues = {
  name: "",
  times: 1,
  per: 2,
  periodUnit: "week",
  requirements: {},
  customFields: {},
};

export default function ServiceCategoryFormPage({ categoryId }: { categoryId?: string }) {
  const showToast = useToast();
  useRecentItem(
    categoryId
      ? {
          type: "serviceCategory",
          id: categoryId,
          link: `/portal/service-categories/${encodeURIComponent(categoryId)}`,
        }
      : null,
  );
  const isEditing = categoryId !== undefined;
  const queryClient = useQueryClient();
  const categoryQuery = useQuery({
    queryKey: ["service-categories", categoryId],
    queryFn: () => getServiceCategory(categoryId ?? ""),
    enabled: Boolean(categoryId),
  });
  const loadedCategory = categoryQuery.data ?? null;
  const initializedCategoryIdRef = useRef<string | null>(null);
  const [category, setCategory] = useState<CategoryFormValues>(emptyCategory);
  const loading = isEditing && categoryQuery.isPending;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const saveMutation = useMutation({
    mutationFn: async (values: CategoryFormValues) =>
      categoryId ? updateServiceCategory(categoryId, values) : createServiceCategory(values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["service-categories"] });
    },
  });
  const deleteMutation = useMutation({
    mutationFn: deleteServiceCategory,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["service-categories"] });
    },
  });

  useEffect(() => {
    if (loadedCategory && initializedCategoryIdRef.current !== loadedCategory.id) {
      initializedCategoryIdRef.current = loadedCategory.id;
      setCategory({
        name: loadedCategory.name,
        times: loadedCategory.times,
        per: loadedCategory.per,
        periodUnit: loadedCategory.periodUnit,
        requirements: loadedCategory.requirements,
        customFields: loadedCategory.customFields,
      });
    }
    if (categoryQuery.isError) {
      setError(
        categoryQuery.error instanceof Error
          ? categoryQuery.error
          : "Unable to load this category.",
      );
    }
  }, [categoryQuery.error, categoryQuery.isError, loadedCategory]);

  function updateField<K extends keyof CategoryFormValues>(key: K, value: CategoryFormValues[K]) {
    setCategory((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await saveMutation.mutateAsync(category);
      showToast(categoryId ? "Service category saved." : "Service category created.");
      route("/portal/service-categories");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to save this category.");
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
      await deleteMutation.mutateAsync(categoryId);
      showToast("Service category deleted.");
      route("/portal/service-categories");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to delete this category.");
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
            <ErrorContent error={error} />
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
              <fieldset class="space-y-3">
                <legend class="text-sm font-semibold text-slate-700">Required documentation</legend>
                <div class="grid gap-3 sm:grid-cols-2">
                  {serviceRequirementOptions.map(({ value, label }) => (
                    <label
                      class="flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-3"
                      key={value}
                    >
                      <input
                        checked={category.requirements[value] ?? false}
                        onChange={(event) =>
                          updateField("requirements", {
                            ...category.requirements,
                            [value]: event.currentTarget.checked,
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
                {(() => {
                  if (busy) {
                    return "Saving…";
                  }
                  if (isEditing) {
                    return "Save changes";
                  }
                  return "Add service category";
                })()}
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
