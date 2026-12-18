import type { CustomFields, Visit } from "@thecaringplace/open-pantry-contracts";
import { Plus, Trash2 } from "lucide-preact";
import { useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { toIsoDateTime, toLocalDateTimeInput } from "./date-time.js";
import {
  ConfiguredCustomFields,
  ConfiguredFieldRenderer,
  type FormField,
} from "./configured-fields.js";
import { Button, RequiredIndicator } from "./primitives.js";

export type VisitEntryValues = Pick<
  Visit,
  "occurredAt" | "legacyId" | "customFields" | "administrations"
>;

export interface VisitEntryService {
  id: string;
  name: string;
  active?: boolean;
}

export function VisitEntryFields({
  value,
  visitFields,
  administrationFields,
  services,
  onChange,
  administrationDetails,
}: {
  value: VisitEntryValues;
  visitFields: FormField[];
  administrationFields: FormField[];
  services: VisitEntryService[];
  onChange: (patch: Partial<VisitEntryValues>) => void;
  administrationDetails?: { index: number; content: ComponentChildren } | undefined;
}) {
  const [pendingServiceId, setPendingServiceId] = useState("");
  const [pendingQuantity, setPendingQuantity] = useState(1);
  const visitFieldsByKey = new Map(visitFields.map((field) => [field.key, field]));
  const administrationFieldsByKey = new Map(
    administrationFields.map((field) => [field.key, field]),
  );
  const administrationsField = visitFieldsByKey.get("administrations");
  const serviceField = administrationFieldsByKey.get("serviceId");
  const quantityField = administrationFieldsByKey.get("quantity");
  const selectedIds = new Set(value.administrations.map(({ serviceId }) => serviceId));
  const pendingService = services.find(({ id }) => id === pendingServiceId);

  function updateAdministration(index: number, patch: Partial<Visit["administrations"][number]>) {
    onChange({
      administrations: value.administrations.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    });
  }

  function addService() {
    if (!pendingService || selectedIds.has(pendingService.id)) {
      return;
    }
    onChange({
      administrations: [
        ...value.administrations,
        {
          serviceId: pendingService.id,
          serviceName: pendingService.name,
          quantity: pendingQuantity,
          comments: "",
          customFields: {},
        },
      ],
    });
    setPendingServiceId("");
    setPendingQuantity(1);
  }

  function updateVisitCustomFields(customFields: CustomFields) {
    onChange({ customFields });
  }

  return (
    <>
      <section aria-labelledby="visit-details-heading" class="space-y-5">
        <h2 class="text-lg font-semibold text-slate-900" id="visit-details-heading">
          Visit details
        </h2>
        <ConfiguredFieldRenderer
          field={visitFieldsByKey.get("occurredAt")}
          value={toLocalDateTimeInput(value.occurredAt)}
          onChange={(nextValue) =>
            onChange({ occurredAt: typeof nextValue === "string" ? toIsoDateTime(nextValue) : "" })
          }
        />
        <ConfiguredFieldRenderer
          field={visitFieldsByKey.get("legacyId")}
          value={value.legacyId}
          onChange={(nextValue) => onChange({ legacyId: String(nextValue ?? "") })}
        />
        <div class="grid gap-3 sm:grid-cols-2">
          <ConfiguredCustomFields
            fields={visitFields}
            values={value.customFields}
            onChange={updateVisitCustomFields}
          />
        </div>
      </section>

      {administrationsField?.isVisible && (
        <section aria-labelledby="visit-services-heading" class="space-y-5">
          <h2 class="text-lg font-semibold text-slate-900" id="visit-services-heading">
            Services &amp; notes
          </h2>
          <fieldset class="space-y-4 border-t border-slate-200 pt-5">
            <legend class="text-lg font-semibold text-slate-900">
              {administrationsField.label}
            </legend>
            <p class="text-sm text-slate-600">
              Record each service and quantity provided to the selected client.
            </p>
            <div class="space-y-4">
              {value.administrations.map((administration, index) => {
                const service = services.find(({ id }) => id === administration.serviceId);
                return (
                  <section
                    class="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[minmax(0,1fr)_8rem_auto]"
                    key={`${administration.serviceId}-${index}`}
                    aria-label={service?.name ?? administration.serviceName}
                  >
                    <div class="space-y-3">
                      <p class="font-medium text-slate-900">
                        {service?.name ?? administration.serviceName}
                        {service?.active === false ? " · inactive" : ""}
                      </p>
                      <label class="block space-y-1.5">
                        <span class="text-sm font-semibold text-slate-700">Comments</span>
                        <textarea
                          class="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2"
                          maxLength={2000}
                          onInput={(event) =>
                            updateAdministration(index, { comments: event.currentTarget.value })
                          }
                          rows={4}
                          value={administration.comments ?? ""}
                        />
                      </label>
                    </div>
                    <ConfiguredFieldRenderer
                      field={quantityField}
                      value={administration.quantity}
                      onChange={(nextValue) =>
                        updateAdministration(index, {
                          quantity: typeof nextValue === "number" ? nextValue : 0,
                        })
                      }
                    />
                    <Button
                      aria-label={`Remove ${administration.serviceName}`}
                      class="self-start"
                      onClick={() =>
                        onChange({
                          administrations: value.administrations.filter(
                            (_, itemIndex) => itemIndex !== index,
                          ),
                        })
                      }
                      size="icon"
                      type="button"
                      variant="danger-outline"
                    >
                      <Trash2 aria-hidden="true" size={18} />
                    </Button>
                    <div class="grid gap-3 sm:col-span-3 sm:grid-cols-2">
                      <ConfiguredCustomFields
                        fields={administrationFields}
                        values={administration.customFields}
                        onChange={(customFields) => updateAdministration(index, { customFields })}
                      />
                    </div>
                    {administrationDetails?.index === index && (
                      <div class="min-w-0 sm:col-span-3">{administrationDetails.content}</div>
                    )}
                  </section>
                );
              })}
            </div>
            {administrationDetails?.index === -1 && administrationDetails.content}
            {serviceField?.isVisible && (
              <div class="flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4">
                <label class="min-w-56 flex-1 space-y-1.5">
                  <span class="text-sm font-semibold text-slate-700">
                    {serviceField.label}
                    {serviceField.isRequired && <RequiredIndicator />}
                  </span>
                  <select
                    class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                    onChange={(event) => setPendingServiceId(event.currentTarget.value)}
                    value={pendingServiceId}
                  >
                    <option value="">Choose a service</option>
                    {services
                      .filter(({ id }) => !selectedIds.has(id))
                      .map((service) => (
                        <option key={service.id} value={service.id}>
                          {service.name}
                          {service.active === false ? " · inactive" : ""}
                        </option>
                      ))}
                  </select>
                </label>
                <div class="w-32">
                  <ConfiguredFieldRenderer
                    field={quantityField}
                    value={pendingQuantity}
                    onChange={(nextValue) =>
                      setPendingQuantity(
                        typeof nextValue === "number" && nextValue > 0 ? nextValue : 1,
                      )
                    }
                  />
                </div>
                <Button
                  aria-label="Add service"
                  disabled={!pendingServiceId}
                  onClick={addService}
                  size="standard"
                  type="button"
                  variant="secondary"
                >
                  <Plus aria-hidden="true" size={18} /> Add service
                </Button>
              </div>
            )}
          </fieldset>
        </section>
      )}
      {!administrationsField?.isVisible && administrationDetails?.content}
    </>
  );
}
