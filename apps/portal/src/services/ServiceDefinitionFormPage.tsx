import type { TargetedEvent } from "preact";
import { useEffect, useState } from "preact/hooks";
import { route } from "preact-router";
import { Notice, Button } from "@thecaringplace/open-pantry-ui";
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
  const [service, setService] = useState(emptyService);
  const [loadedService, setLoadedService] = useState<ServiceDefinition | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<EntitySelection | null>(null);
  const [loading, setLoading] = useState(isEditing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (
      serviceDefinitionId ? getServiceDefinition(serviceDefinitionId) : Promise.resolve(undefined)
    )
      .then((loadedServiceDefinition) => {
        if (!active) {
          return undefined;
        }
        if (loadedServiceDefinition) {
          setLoadedService(loadedServiceDefinition);
          setService(serviceDefinitionFieldsSchema.parse(loadedServiceDefinition));
          setSelectedCategory({
            id: loadedServiceDefinition.categoryId,
            label: "Resolving category…",
          });
        }
        return undefined;
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Unable to load service settings.");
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
  }, [serviceDefinitionId]);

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
      if (serviceDefinitionId) {
        await updateServiceDefinition(serviceDefinitionId, body);
      } else {
        await createServiceDefinition(body);
      }
      route("/portal/services");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save this service type.");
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
      await deleteServiceDefinition(serviceDefinitionId);
      route("/portal/services");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to delete this service type.");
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
            {error ?? fieldsError}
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
