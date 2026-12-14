import type { TargetedEvent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { route } from "preact-router";
import { ErrorContent, Notice, Button } from "@thecaringplace/open-pantry-ui";
import { useToast } from "../components/ToastProvider.js";
import {
  defaultFacilityHours,
  facilityDetailsSchema,
  type Facility,
} from "@thecaringplace/open-pantry-contracts";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { AdminCard } from "../components/AdminCard.js";
import { DangerZone } from "../components/DangerZone.js";
import { PageHeading } from "../components/PageHeading.js";
import { ConfiguredCustomFields, ConfiguredFieldRenderer } from "../fields/ConfiguredFields.js";
import { useFormFields } from "../fields/useFormFields.js";
import { listServiceDefinitions } from "../services/api.js";
import { useRecentItem } from "../home/useRecentItem.js";
import {
  createFacility,
  deleteFacility,
  generateTimeTrackerCode,
  getFacility,
  updateFacility,
} from "./api.js";

const days = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;
type Day = (typeof days)[number];
type FacilityFormValues = Omit<
  Facility,
  "id" | "createdBy" | "createdAt" | "updatedBy" | "updatedAt"
>;
type HoursForm = Record<Day, { open: string; close: string }>;

const weekdayLabels: Record<Day, string> = {
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
  sunday: "Sunday",
};

const emptyFacility: FacilityFormValues = {
  name: "",
  address1: null,
  address2: null,
  city: null,
  region: null,
  postalCode: null,
  active: true,
  email: null,
  phone: null,
  timezone: "America/New_York",
  services: [],
  hours: defaultFacilityHours,
  customFields: {},
};

export default function FacilityFormPage({ facilityId }: { facilityId?: string }) {
  const showToast = useToast();
  useRecentItem(
    facilityId
      ? {
          type: "facility",
          id: facilityId,
          link: `/portal/facilities/${encodeURIComponent(facilityId)}`,
        }
      : null,
  );
  const {
    fields,
    fieldsByKey,
    loading: loadingFields,
    error: fieldsError,
  } = useFormFields("facility");
  const contactFieldKeys = [
    "address1",
    "address2",
    "city",
    "region",
    "postalCode",
    "phone",
    "email",
  ];
  const isEditing = facilityId !== undefined;
  const queryClient = useQueryClient();
  const facilityQuery = useQuery({
    queryKey: ["facilities", facilityId],
    queryFn: () => getFacility(facilityId ?? ""),
    enabled: Boolean(facilityId),
  });
  const serviceDefinitionsQuery = useQuery({
    queryKey: ["service-definitions"],
    queryFn: listServiceDefinitions,
  });
  const initializedFacilityIdRef = useRef<string | null>(null);
  const [facility, setFacility] = useState<FacilityFormValues>(emptyFacility);
  const [hours, setHours] = useState<HoursForm>(blankHours());
  const loadedFacility = facilityQuery.data ?? null;
  const serviceDefinitions = serviceDefinitionsQuery.data ?? [];
  const loadingServices = serviceDefinitionsQuery.isPending;
  const loading = (isEditing && facilityQuery.isPending) || loadingServices;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const [setupCode, setSetupCode] = useState<string | null>(null);
  const saveMutation = useMutation({
    mutationFn: async (body: FacilityFormValues) =>
      facilityId ? updateFacility(facilityId, body) : createFacility(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["facilities"] });
    },
  });
  const deleteMutation = useMutation({
    mutationFn: deleteFacility,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["facilities"] });
    },
  });
  const setupCodeMutation = useMutation({
    mutationFn: generateTimeTrackerCode,
    gcTime: 0,
  });

  useEffect(() => {
    if (facilityId && loadedFacility && initializedFacilityIdRef.current !== facilityId) {
      initializedFacilityIdRef.current = facilityId;
      setFacility(facilityDetailsSchema.parse(loadedFacility));
      setHours(hoursForm(loadedFacility.hours));
    }
    if (facilityQuery.isError || serviceDefinitionsQuery.isError) {
      const reason = facilityQuery.error ?? serviceDefinitionsQuery.error;
      setError(reason instanceof Error ? reason : "Unable to load facility settings.");
    }
  }, [
    facilityId,
    facilityQuery.data,
    facilityQuery.error,
    facilityQuery.isError,
    loadedFacility,
    serviceDefinitionsQuery.error,
    serviceDefinitionsQuery.isError,
  ]);

  function updateField<K extends keyof FacilityFormValues>(key: K, value: FacilityFormValues[K]) {
    setFacility((current) => ({ ...current, [key]: value }));
  }

  function updateHours(day: Day, key: "open" | "close", value: string) {
    setHours((current) => ({ ...current, [day]: { ...current[day], [key]: value } }));
  }

  function updateService(name: string, checked: boolean) {
    updateField(
      "services",
      checked
        ? [...new Set([...facility.services, name])]
        : facility.services.filter((service) => service !== name),
    );
  }

  async function handleSubmit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = facilityDetailsSchema.parse({ ...facility, hours: normalizedHours(hours) });
      await saveMutation.mutateAsync(body);
      showToast(facilityId ? "Facility saved." : "Facility created.");
      route("/portal/facilities");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to save this facility.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!facilityId || !window.confirm(`Delete ${facility.name}? This cannot be undone.`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteMutation.mutateAsync(facilityId);
      showToast("Facility deleted.");
      route("/portal/facilities");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to delete this facility.");
      setBusy(false);
    }
  }

  async function handleGenerateSetupCode() {
    if (!facilityId) {
      return;
    }
    setBusy(true);
    setError(null);
    setSetupCode(null);
    try {
      setSetupCode((await setupCodeMutation.mutateAsync(facilityId)).setupCode);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to generate a setup code.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeading title={isEditing ? "Edit facility" : "Add facility"} />
      <AdminCard class="max-w-3xl space-y-6">
        <a
          class="text-sm font-semibold text-brand-primary hover:underline"
          href="/portal/facilities"
        >
          ← All facilities
        </a>
        {error && (
          <Notice role="alert" tone="warning">
            <ErrorContent error={error} />
          </Notice>
        )}
        {fieldsError && (
          <Notice role="alert" tone="warning">
            <ErrorContent error={fieldsError} />
          </Notice>
        )}
        {!fieldsError && (loading || loadingFields) && (
          <p class="text-slate-500">Loading facility…</p>
        )}
        {!fieldsError && !loading && !loadingFields && (
          <div class="space-y-6">
            <form class="space-y-5" onSubmit={(event) => void handleSubmit(event)}>
              <ConfiguredFieldRenderer
                field={fieldsByKey.get("name")}
                value={facility.name}
                onChange={(value) => updateField("name", typeof value === "string" ? value : "")}
              />
              <ConfiguredFieldRenderer
                field={fieldsByKey.get("active")}
                value={facility.active}
                onChange={(value) => updateField("active", value === true)}
              />
              {contactFieldKeys.some((key) => fieldsByKey.get(key)?.isVisible) && (
                <fieldset class="space-y-3 rounded-lg border border-slate-200 p-4">
                  <legend class="px-1 font-semibold">Address and contact</legend>
                  <ConfiguredFieldRenderer
                    field={fieldsByKey.get("address1")}
                    value={facility.address1}
                    onChange={(value) =>
                      updateField("address1", typeof value === "string" ? value || null : null)
                    }
                  />
                  <ConfiguredFieldRenderer
                    field={fieldsByKey.get("address2")}
                    value={facility.address2}
                    onChange={(value) =>
                      updateField("address2", typeof value === "string" ? value || null : null)
                    }
                  />
                  <div class="grid gap-3 sm:grid-cols-3">
                    <ConfiguredFieldRenderer
                      field={fieldsByKey.get("city")}
                      value={facility.city}
                      onChange={(value) =>
                        updateField("city", typeof value === "string" ? value || null : null)
                      }
                    />
                    <ConfiguredFieldRenderer
                      field={fieldsByKey.get("region")}
                      value={facility.region}
                      onChange={(value) =>
                        updateField("region", typeof value === "string" ? value || null : null)
                      }
                    />
                    <ConfiguredFieldRenderer
                      field={fieldsByKey.get("postalCode")}
                      value={facility.postalCode}
                      onChange={(value) =>
                        updateField("postalCode", typeof value === "string" ? value || null : null)
                      }
                    />
                  </div>
                  <div class="grid gap-3 sm:grid-cols-2">
                    <ConfiguredFieldRenderer
                      field={fieldsByKey.get("phone")}
                      value={facility.phone}
                      onChange={(value) =>
                        updateField("phone", typeof value === "string" ? value || null : null)
                      }
                    />
                    <ConfiguredFieldRenderer
                      field={fieldsByKey.get("email")}
                      value={facility.email}
                      onChange={(value) =>
                        updateField("email", typeof value === "string" ? value || null : null)
                      }
                    />
                  </div>
                </fieldset>
              )}
              <ConfiguredFieldRenderer
                field={fieldsByKey.get("timezone")}
                value={facility.timezone}
                onChange={(value) =>
                  updateField("timezone", typeof value === "string" ? value : "")
                }
              />
              {fieldsByKey.get("services")?.isVisible && (
                <fieldset class="space-y-3 rounded-lg border border-slate-200 p-4">
                  <legend class="px-1 font-semibold">{fieldsByKey.get("services")?.label}</legend>
                  <p class="text-sm text-slate-600">
                    Select the service types available at this facility.
                  </p>
                  {serviceDefinitions.length === 0 && (
                    <p class="text-sm text-slate-600">
                      No service types are available.{" "}
                      <a
                        class="font-semibold text-brand-primary hover:underline"
                        href="/portal/services/new"
                      >
                        Add a service type
                      </a>{" "}
                      first.
                    </p>
                  )}
                  {serviceDefinitions.length > 0 && (
                    <div class="grid gap-2 sm:grid-cols-2">
                      {serviceDefinitions.map((definition) => {
                        const selected = facility.services.includes(definition.name);
                        return (
                          <label
                            class="flex items-center gap-2 rounded-md px-2 py-1"
                            key={definition.id}
                          >
                            <input
                              checked={selected}
                              disabled={!definition.active && !selected}
                              onChange={(event) =>
                                updateService(definition.name, event.currentTarget.checked)
                              }
                              type="checkbox"
                            />
                            <span>
                              {definition.name}
                              {!definition.active && (
                                <span class="ml-1 text-slate-500">(inactive)</span>
                              )}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </fieldset>
              )}
              {fieldsByKey.get("hours")?.isVisible && (
                <fieldset class="space-y-3 rounded-lg border border-slate-200 p-4">
                  <legend class="px-1 font-semibold">{fieldsByKey.get("hours")?.label}</legend>
                  <p class="text-sm text-slate-600">Leave both times blank when closed.</p>
                  {days.map((day) => (
                    <div class="grid grid-cols-[5rem_1fr_1fr] items-center gap-3" key={day}>
                      <span class="text-sm font-medium">{weekdayLabels[day]}</span>
                      <label>
                        <span class="sr-only">{weekdayLabels[day]} opening time</span>
                        <input
                          aria-label={`${weekdayLabels[day]} opening time`}
                          class="min-h-10 w-full rounded-lg border border-slate-300 px-2 text-sm"
                          onInput={(event) => updateHours(day, "open", event.currentTarget.value)}
                          type="time"
                          value={hours[day].open}
                        />
                      </label>
                      <label>
                        <span class="sr-only">{weekdayLabels[day]} closing time</span>
                        <input
                          aria-label={`${weekdayLabels[day]} closing time`}
                          class="min-h-10 w-full rounded-lg border border-slate-300 px-2 text-sm"
                          onInput={(event) => updateHours(day, "close", event.currentTarget.value)}
                          type="time"
                          value={hours[day].close}
                        />
                      </label>
                    </div>
                  ))}
                </fieldset>
              )}
              <div class="grid gap-3 sm:grid-cols-2">
                <ConfiguredCustomFields
                  fields={fields}
                  values={facility.customFields}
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
                  return "Add facility";
                })()}
              </Button>
            </form>
            {facilityId && (
              <div class="space-y-3 border-t border-slate-200 pt-5">
                <h2 class="font-semibold text-slate-900">Time tracker setup</h2>
                <p class="text-sm text-slate-600">
                  Generate a location-specific code, then enter it once on the time tracker device.
                  Generating another code immediately invalidates the previous one.
                </p>
                <Button
                  variant="secondary"
                  disabled={busy || !facility.active}
                  onClick={() => void handleGenerateSetupCode()}
                  type="button"
                >
                  Generate setup code
                </Button>
                {setupCode && (
                  <output class="block rounded-lg border border-slate-200 bg-slate-50 p-4 text-slate-800">
                    <span class="block font-semibold">
                      Copy this code now; it will not be shown again.
                    </span>
                    <code class="mt-1 block break-all text-lg">{setupCode}</code>
                  </output>
                )}
              </div>
            )}
          </div>
        )}
      </AdminCard>
      {facilityId && loadedFacility && (
        <div class="max-w-3xl">
          <AuditMetadata audit={loadedFacility} />
        </div>
      )}
      {facilityId && loadedFacility && (
        <DangerZone
          buttonLabel="Delete facility"
          className="mt-6 max-w-3xl"
          description="Facilities referenced by existing records cannot be deleted."
          disabled={busy}
          onDelete={() => void handleDelete()}
        />
      )}
    </>
  );
}

function blankHours(): HoursForm {
  return {
    monday: { open: "", close: "" },
    tuesday: { open: "", close: "" },
    wednesday: { open: "", close: "" },
    thursday: { open: "", close: "" },
    friday: { open: "", close: "" },
    saturday: { open: "", close: "" },
    sunday: { open: "", close: "" },
  };
}

function hoursForm(value: Facility["hours"]): HoursForm {
  return {
    monday: { open: value.monday.open ?? "", close: value.monday.close ?? "" },
    tuesday: { open: value.tuesday.open ?? "", close: value.tuesday.close ?? "" },
    wednesday: { open: value.wednesday.open ?? "", close: value.wednesday.close ?? "" },
    thursday: { open: value.thursday.open ?? "", close: value.thursday.close ?? "" },
    friday: { open: value.friday.open ?? "", close: value.friday.close ?? "" },
    saturday: { open: value.saturday.open ?? "", close: value.saturday.close ?? "" },
    sunday: { open: value.sunday.open ?? "", close: value.sunday.close ?? "" },
  };
}

function normalizedHours(value: HoursForm): Facility["hours"] {
  return {
    monday: normalizedDayHours(value.monday),
    tuesday: normalizedDayHours(value.tuesday),
    wednesday: normalizedDayHours(value.wednesday),
    thursday: normalizedDayHours(value.thursday),
    friday: normalizedDayHours(value.friday),
    saturday: normalizedDayHours(value.saturday),
    sunday: normalizedDayHours(value.sunday),
  };
}

function normalizedDayHours(value: HoursForm[Day]): Facility["hours"][Day] {
  return value.open && value.close
    ? { open: value.open, close: value.close }
    : { open: null, close: null };
}
