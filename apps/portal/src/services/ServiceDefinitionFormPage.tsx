import type { TargetedEvent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { route } from "preact-router";
import { ErrorContent, Notice, Button } from "@thecaringplace/open-pantry-ui";
import { useToast } from "../components/ToastProvider.js";
import {
  serviceDefinitionFieldsSchema,
  type ServiceCategory,
  type ServiceDefinition,
} from "@thecaringplace/open-pantry-contracts";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { AdminCard } from "../components/AdminCard.js";
import { DangerZone } from "../components/DangerZone.js";
import { EntityPicker, type EntitySelection } from "../components/EntityPicker.js";
import { PageHeading } from "../components/PageHeading.js";
import { ConfiguredCustomFields, ConfiguredFieldRenderer } from "../fields/ConfiguredFields.js";
import { useFormFields } from "../fields/useFormFields.js";
import {
  createServiceDefinition,
  deleteServiceDefinition,
  getServiceCategory,
  getServiceDefinition,
  listServiceCategoriesPage,
  updateServiceDefinition,
} from "./api.js";
import { useRecentItem } from "../home/useRecentItem.js";

const emptyService: Pick<
  ServiceDefinition,
  "name" | "description" | "categoryId" | "active" | "customFields"
> = {
  name: "",
  description: "",
  categoryId: "",
  active: true,
  customFields: {},
};

export default function ServiceDefinitionFormPage({
  serviceDefinitionId,
}: {
  serviceDefinitionId?: string;
}) {
  const showToast = useToast();
  useRecentItem(
    serviceDefinitionId
      ? {
          type: "service",
          id: serviceDefinitionId,
          link: `/portal/services/${encodeURIComponent(serviceDefinitionId)}`,
        }
      : null,
  );
  const {
    fields,
    fieldsByKey,
    loading: fieldsLoading,
    error: fieldsError,
  } = useFormFields("service");
  const isEditing = serviceDefinitionId !== undefined;
  const queryClient = useQueryClient();
  const serviceQuery = useQuery({
    queryKey: ["service-definitions", serviceDefinitionId],
    queryFn: () => getServiceDefinition(serviceDefinitionId ?? ""),
    enabled: Boolean(serviceDefinitionId),
  });
  const initializedServiceIdRef = useRef<string | null>(null);
  const [service, setService] = useState(emptyService);
  const loadedService = serviceQuery.data ?? null;
  const [selectedCategory, setSelectedCategory] = useState<EntitySelection | null>(null);
  const loading = isEditing && serviceQuery.isPending;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const saveMutation = useMutation({
    mutationFn: async (body: typeof emptyService) =>
      serviceDefinitionId
        ? updateServiceDefinition(serviceDefinitionId, body)
        : createServiceDefinition(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["service-definitions"] });
    },
  });
  const deleteMutation = useMutation({
    mutationFn: deleteServiceDefinition,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["service-definitions"] });
    },
  });

  useEffect(() => {
    if (loadedService && initializedServiceIdRef.current !== loadedService.id) {
      initializedServiceIdRef.current = loadedService.id;
      setService(serviceDefinitionFieldsSchema.parse(loadedService));
      setSelectedCategory({ id: loadedService.categoryId, label: "Resolving category…" });
    }
    if (serviceQuery.isError) {
      setError(
        serviceQuery.error instanceof Error
          ? serviceQuery.error
          : "Unable to load service settings.",
      );
    }
  }, [loadedService, serviceQuery.error, serviceQuery.isError]);

  function updateField<K extends keyof typeof emptyService>(
    key: K,
    value: (typeof emptyService)[K],
  ) {
    setService((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = serviceDefinitionFieldsSchema.parse(service);
      await saveMutation.mutateAsync(body);
      showToast(serviceDefinitionId ? "Service type saved." : "Service type created.");
      route("/portal/services");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to save this service type.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!serviceDefinitionId || !window.confirm(`Delete ${service.name}? This cannot be undone.`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteMutation.mutateAsync(serviceDefinitionId);
      showToast("Service type deleted.");
      route("/portal/services");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to delete this service type.");
      setBusy(false);
    }
  }

  const categoryField = fieldsByKey.get("categoryId");

  return (
    <>
      <PageHeading title={isEditing ? "Edit service type" : "Add service type"} />
      <AdminCard class="max-w-3xl space-y-6">
        <a class="text-sm font-semibold text-brand-primary hover:underline" href="/portal/services">
          ← All service types
        </a>
        {(error || fieldsError) && (
          <Notice role="alert" tone="warning">
            <ErrorContent error={error ?? fieldsError} />
          </Notice>
        )}
        {loading || fieldsLoading ? (
          <p class="text-slate-500">Loading service type…</p>
        ) : (
          <div class="space-y-7">
            <form class="space-y-5" onSubmit={(event) => void handleSubmit(event)}>
              <div>
                <p class="mt-1 text-sm text-slate-600">
                  Configure the service name, description, category, and availability.
                </p>
              </div>
              <ConfiguredFieldRenderer
                field={fieldsByKey.get("name")}
                value={service.name}
                onChange={(value) => updateField("name", typeof value === "string" ? value : "")}
              />
              <ConfiguredFieldRenderer
                field={fieldsByKey.get("description")}
                value={service.description}
                onChange={(value) =>
                  updateField("description", typeof value === "string" ? value : "")
                }
              />
              {categoryField?.isVisible && (
                <EntityPicker<ServiceCategory>
                  emptyMessage="No service categories found."
                  queryKey={["service-categories"]}
                  getId={(category) => category.id}
                  getLabel={(category) => category.name || category.id}
                  label={categoryField.label}
                  loadById={getServiceCategory}
                  loadPage={listServiceCategoriesPage}
                  required={categoryField.isRequired}
                  onSelect={(category) => {
                    setSelectedCategory({ id: category.id, label: category.name || category.id });
                    updateField("categoryId", category.id);
                  }}
                  selected={selectedCategory}
                />
              )}
              <ConfiguredFieldRenderer
                field={fieldsByKey.get("active")}
                value={service.active}
                onChange={(value) => updateField("active", value === true)}
              />
              <div class="grid gap-3 sm:grid-cols-2">
                <ConfiguredCustomFields
                  fields={fields}
                  values={service.customFields}
                  onChange={(customFields) => updateField("customFields", customFields)}
                />
              </div>
              <Button variant="primary" disabled={busy} type="submit">
                {(() => {
                  if (busy) {
                    return "Saving…";
                  }
                  if (isEditing) {
                    return "Save changes";
                  }
                  return "Add service type";
                })()}
              </Button>
            </form>
            {loadedService && <AuditMetadata audit={loadedService} />}
          </div>
        )}
      </AdminCard>
      {serviceDefinitionId && loadedService && (
        <DangerZone
          buttonLabel="Delete service type"
          className="mt-6 max-w-3xl"
          disabled={busy}
          onDelete={() => void handleDelete()}
        />
      )}
    </>
  );
}
