import type { TargetedEvent } from "preact";
import { useCallback, useEffect, useState } from "preact/hooks";
import { Plus, Trash2 } from "lucide-preact";
import { Notice, Button } from "@thecaringplace/open-pantry-ui";
import {
  formatName,
  visitStatusSchema,
  type Person,
  type ServiceDefinition,
  type Visit,
  type VisitEligibilityResponse,
} from "@thecaringplace/open-pantry-contracts";
import { getCurrentPerson, getPerson, listPeopleByRolePage } from "../people/api.js";
import {
  getServiceDefinition,
  listServiceDefinitions,
  listServiceDefinitionsPage,
} from "../services/api.js";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { AdminCard } from "../components/AdminCard.js";
import { DangerZone } from "../components/DangerZone.js";
import { EntityPicker, type EntitySelection } from "../components/EntityPicker.js";
import { PageHeading } from "../components/PageHeading.js";
import { toIsoDateTime, toLocalDateTimeInput } from "../shared/date-time.js";
import { ConfiguredCustomFields, ConfiguredFieldRenderer } from "../fields/ConfiguredFields.js";
import { useFormFields } from "../fields/useFormFields.js";
import { createVisit, deleteVisit, getVisit, getVisitEligibility, updateVisit } from "./api.js";
import { useRecentItem } from "../home/useRecentItem.js";
import { EntityNotesAndFilesPanel } from "../components/EntityNotesAndFilesPanel.js";
import VisitReadOnlyPage from "./VisitReadOnlyPage.js";

const emptyVisit: Visit = {
  id: "",
  occurredAt: new Date().toISOString(),
  performedByVolunteerId: null,
  status: "in_progress",
  legacyId: "",
  clientId: "",
  administrations: [],
  clientSnapshot: null,
  customFields: {},
  createdBy: null,
  createdAt: new Date().toISOString(),
  updatedBy: null,
  updatedAt: new Date().toISOString(),
};

type VisitClient = Person;

export default function VisitFormPage(props: {
  visitId?: string;
  canManageOperations?: boolean;
  readOnly?: boolean;
}) {
  if (props.readOnly && props.visitId) {
    return <VisitReadOnlyPage visitId={props.visitId} />;
  }
  return <VisitEditorPage {...props} />;
}

function VisitEditorPage({
  visitId,
  canManageOperations = false,
}: {
  visitId?: string;
  canManageOperations?: boolean;
}) {
  useRecentItem(
    visitId
      ? {
          type: "visit",
          id: visitId,
          link: `/portal/visits/${encodeURIComponent(visitId)}`,
        }
      : null,
  );
  const {
    fields,
    fieldsByKey,
    loading: fieldsLoading,
    error: fieldsError,
  } = useFormFields("visit");
  const {
    fields: administrationFields,
    fieldsByKey: administrationFieldsByKey,
    loading: administrationFieldsLoading,
    error: administrationFieldsError,
  } = useFormFields("service_administration");
  const isEditing = visitId !== undefined;
  const initialClientId = isEditing
    ? null
    : new URLSearchParams(window.location.search).get("clientId");
  const loadClientPage = useCallback(
    (query: Parameters<typeof listPeopleByRolePage>[0]) => listPeopleByRolePage(query, "client"),
    [],
  );
  const loadVolunteerPage = useCallback(
    (query: Parameters<typeof listPeopleByRolePage>[0]) => listPeopleByRolePage(query, "volunteer"),
    [],
  );
  const loadServicePage = useCallback(
    (query: Parameters<typeof listServiceDefinitionsPage>[0]) => listServiceDefinitionsPage(query),
    [],
  );
  const [visit, setVisit] = useState<Visit>(emptyVisit);
  const [loadedVisit, setLoadedVisit] = useState<Visit | null>(null);
  const [selectedClient, setSelectedClient] = useState<EntitySelection | null>(null);
  const [selectedRunner, setSelectedRunner] = useState<EntitySelection | null>(null);
  const [services, setServices] = useState<ServiceDefinition[]>([]);
  const [loading, setLoading] = useState(isEditing || Boolean(initialClientId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingServiceId, setPendingServiceId] = useState("");
  const [pendingQuantity, setPendingQuantity] = useState(1);
  const [eligibilityWarnings, setEligibilityWarnings] = useState<
    VisitEligibilityResponse["ineligibleCategories"]
  >([]);
  const [eligibilityLoading, setEligibilityLoading] = useState(false);
  const [eligibilityError, setEligibilityError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"details" | "notes-files">("details");

  useEffect(() => {
    setActiveTab("details");
  }, [visitId]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [loadedServices, visitResult, initialClient, ownVolunteer] = await Promise.all([
          listServiceDefinitions(),
          visitId ? getVisit(visitId) : Promise.resolve(undefined),
          initialClientId && !visitId ? getPerson(initialClientId) : Promise.resolve(undefined),
          !visitId && !canManageOperations
            ? getCurrentPerson().catch(() => null)
            : Promise.resolve(null),
        ]);
        const visitVolunteer =
          visitResult?.performedByVolunteerId && !canManageOperations
            ? await getPerson(visitResult.performedByVolunteerId).catch(() => null)
            : null;
        if (!active) {
          return;
        }
        setServices(loadedServices);
        if (visitResult) {
          setLoadedVisit(visitResult);
          setVisit(visitResult);
          setSelectedClient({ id: visitResult.clientId, label: "Resolving client…" });
          setSelectedRunner(
            visitResult.performedByVolunteerId
              ? visitVolunteer
                ? volunteerSelection(visitVolunteer)
                : { id: visitResult.performedByVolunteerId, label: "Resolving volunteer…" }
              : null,
          );
        } else {
          setLoadedVisit(null);
          setSelectedClient(initialClient ? clientSelection(initialClient) : null);
          setSelectedRunner(ownVolunteer ? volunteerSelection(ownVolunteer) : null);
          setVisit({
            ...emptyVisit,
            occurredAt: new Date().toISOString(),
            ...(ownVolunteer ? { performedByVolunteerId: ownVolunteer.id } : {}),
            ...(initialClient ? { clientId: initialClient.id } : {}),
          });
        }
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Unable to load visit details.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [canManageOperations, initialClientId, visitId]);

  const selectedServiceIdsKey = [
    ...new Set(visit.administrations.map(({ serviceId }) => serviceId)),
  ].join("\u001f");

  useEffect(() => {
    const serviceIds = selectedServiceIdsKey ? selectedServiceIdsKey.split("\u001f") : [];
    let active = true;
    if (visitId || !visit.clientId || serviceIds.length === 0) {
      setEligibilityWarnings([]);
      setEligibilityLoading(false);
      setEligibilityError(null);
    } else {
      setEligibilityWarnings([]);
      setEligibilityLoading(true);
      setEligibilityError(null);
      void getVisitEligibility({
        clientId: visit.clientId,
        occurredAt: visit.occurredAt,
        serviceIds,
      })
        .then(({ ineligibleCategories }) => {
          if (active) {
            setEligibilityWarnings(ineligibleCategories);
          }
          return ineligibleCategories;
        })
        .catch((reason: unknown) => {
          if (active) {
            setEligibilityWarnings([]);
            setEligibilityError(
              reason instanceof Error ? reason.message : "Unable to check service eligibility.",
            );
          }
        })
        .finally(() => {
          if (active) {
            setEligibilityLoading(false);
          }
        });
    }

    return () => {
      active = false;
    };
  }, [selectedServiceIdsKey, visit.clientId, visit.occurredAt, visitId]);

  function updateServiceQuantity(serviceId: string, quantity: number) {
    setVisit((current) => ({
      ...current,
      administrations: current.administrations.map((administration) =>
        administration.serviceId === serviceId ? { ...administration, quantity } : administration,
      ),
    }));
  }

  function updateAdministrationCustomFields(
    serviceId: string,
    customFields: Visit["administrations"][number]["customFields"],
  ) {
    setVisit((current) => ({
      ...current,
      administrations: current.administrations.map((administration) =>
        administration.serviceId === serviceId
          ? { ...administration, customFields }
          : administration,
      ),
    }));
  }

  function addService() {
    const service = services.find((item) => item.id === pendingServiceId);
    if (!service || visit.administrations.some((item) => item.serviceId === service.id)) {
      return;
    }
    setVisit((current) => ({
      ...current,
      administrations: [
        ...current.administrations,
        {
          serviceId: service.id,
          serviceName: service.name,
          quantity: pendingQuantity,
          comments: "",
          customFields: {},
        },
      ],
    }));
    setPendingServiceId("");
    setPendingQuantity(1);
  }

  function removeService(serviceId: string) {
    setVisit((current) => ({
      ...current,
      administrations: current.administrations.filter((item) => item.serviceId !== serviceId),
    }));
  }

  async function handleSubmit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const occurredAt = new Date(visit.occurredAt);
      if (Number.isNaN(occurredAt.getTime())) {
        throw new Error("Enter a valid visit date and time.");
      }
      const input = {
        ...visit,
        occurredAt: occurredAt.toISOString(),
        clientSnapshot: visit.clientSnapshot
          ? { ...visit.clientSnapshot, incomeBand: visit.clientSnapshot.incomeBand ?? null }
          : visit.clientSnapshot,
        administrations: visit.administrations.map((administration) => ({
          ...administration,
          comments: administration.comments ?? "",
        })),
      };
      if (visitId) {
        await updateVisit(visitId, input);
      } else {
        await createVisit(input);
      }
      window.location.assign("/portal/visits");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save this visit.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (
      !visitId ||
      !window.confirm("Delete this visit and its service records? This cannot be undone.")
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteVisit(visitId);
      window.location.assign("/portal/visits");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to delete this visit.");
      setBusy(false);
    }
  }

  const serviceById = new Map(services.map((service) => [service.id, service]));
  const performerField = fieldsByKey.get("performedByVolunteerId");
  const clientField = fieldsByKey.get("clientId");
  const administrationsField = fieldsByKey.get("administrations");
  const serviceField = administrationFieldsByKey.get("serviceId");
  const quantityField = administrationFieldsByKey.get("quantity");
  const pendingService = services.find(({ id }) => id === pendingServiceId);

  return (
    <>
      <PageHeading title={isEditing ? "Edit visit" : "Add visit"} />
      {visitId && loadedVisit && !loading && (
        <div
          aria-label="Visit sections"
          class="flex flex-wrap border-b border-slate-200"
          role="tablist"
        >
          <Button
            aria-controls="visit-details-panel"
            aria-selected={activeTab === "details"}
            id="visit-details-tab"
            onClick={() => setActiveTab("details")}
            role="tab"
            type="button"
            variant="tab"
          >
            Details
          </Button>
          <Button
            aria-controls="visit-notes-files-panel"
            aria-selected={activeTab === "notes-files"}
            id="visit-notes-files-tab"
            onClick={() => setActiveTab("notes-files")}
            role="tab"
            type="button"
            variant="tab"
          >
            Notes &amp; files
          </Button>
        </div>
      )}
      <div
        aria-labelledby={visitId && loadedVisit && !loading ? "visit-details-tab" : undefined}
        hidden={Boolean(visitId && loadedVisit && !loading && activeTab !== "details")}
        id={visitId && loadedVisit && !loading ? "visit-details-panel" : undefined}
        role={visitId && loadedVisit && !loading ? "tabpanel" : undefined}
      >
        <AdminCard class="max-w-4xl space-y-6">
          <a class="text-sm font-semibold text-brand-primary hover:underline" href="/portal/visits">
            ← All visits
          </a>
          {(error || fieldsError || administrationFieldsError) && (
            <Notice role="alert" tone="warning">
              {error ?? fieldsError ?? administrationFieldsError}
            </Notice>
          )}
          {loading || fieldsLoading || administrationFieldsLoading ? (
            <p class="text-slate-500">Loading visit…</p>
          ) : (
            <form class="space-y-6" onSubmit={(event) => void handleSubmit(event)}>
              <section aria-labelledby="visit-details-heading" class="space-y-5">
                <h2 class="text-lg font-semibold text-slate-900" id="visit-details-heading">
                  Visit details
                </h2>
                <ConfiguredFieldRenderer
                  field={fieldsByKey.get("occurredAt")}
                  value={toLocalDateTimeInput(visit.occurredAt)}
                  onChange={(value) =>
                    setVisit((current) => ({
                      ...current,
                      occurredAt: typeof value === "string" ? toIsoDateTime(value) : "",
                    }))
                  }
                />
                <ConfiguredFieldRenderer
                  field={fieldsByKey.get("status")}
                  value={visit.status}
                  onChange={(value) => {
                    const status = visitStatusSchema.safeParse(value);
                    if (status.success) {
                      setVisit((current) => ({ ...current, status: status.data }));
                    }
                  }}
                />
                <ConfiguredFieldRenderer
                  field={fieldsByKey.get("legacyId")}
                  value={visit.legacyId}
                  onChange={(value) =>
                    setVisit((current) => ({ ...current, legacyId: String(value ?? "") }))
                  }
                />

                {performerField?.isVisible &&
                  (canManageOperations ? (
                    <EntityPicker<Person>
                      emptyMessage="No volunteers found."
                      getDescription={(volunteer) => volunteer.email ?? ""}
                      getId={(volunteer) => volunteer.id}
                      getLabel={formatName}
                      label={performerField.label}
                      loadById={getPerson}
                      loadPage={loadVolunteerPage}
                      onSelect={(volunteer) => {
                        setSelectedRunner(volunteerSelection(volunteer));
                        setVisit((current) => ({
                          ...current,
                          performedByVolunteerId: volunteer.id,
                        }));
                      }}
                      selected={selectedRunner}
                    />
                  ) : (
                    <section aria-label="Volunteer performer" class="space-y-1.5">
                      <span class="block text-sm font-semibold text-slate-700">
                        {performerField.label}
                      </span>
                      <p class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                        {selectedRunner?.label ?? "No linked volunteer record"}
                      </p>
                    </section>
                  ))}

                {clientField?.isVisible && (
                  <EntityPicker<VisitClient>
                    emptyMessage="No clients found."
                    getDescription={clientDescription}
                    getId={(client) => client.id}
                    getLabel={formatName}
                    label={clientField.label}
                    loadById={getPerson}
                    loadPage={loadClientPage}
                    required={clientField.isRequired}
                    onSelect={(client) => {
                      setSelectedClient(clientSelection(client));
                      setVisit((current) => ({ ...current, clientId: client.id }));
                    }}
                    selected={selectedClient}
                  />
                )}
              </section>

              <section aria-labelledby="visit-services-heading" class="space-y-5">
                <h2 class="text-lg font-semibold text-slate-900" id="visit-services-heading">
                  Services &amp; notes
                </h2>
                {!visitId && eligibilityLoading && (
                  <output class="text-sm text-slate-600">Checking service eligibility…</output>
                )}
                {!visitId && eligibilityError && (
                  <Notice role="alert" tone="warning">
                    Unable to check service eligibility. You can still submit this visit.{" "}
                    {eligibilityError}
                  </Notice>
                )}
                {!visitId && eligibilityWarnings.length > 0 && (
                  <Notice role="alert" tone="warning">
                    <div class="space-y-2">
                      <p>
                        Eligibility warning: the frequency limit has been reached for these
                        services.
                      </p>
                      <ul class="list-inside list-disc space-y-1">
                        {eligibilityWarnings.map((warning) => (
                          <li key={warning.categoryId}>
                            <span class="font-semibold">{warning.serviceNames.join(", ")}</span> (
                            {warning.categoryName}) is limited to {warning.times}{" "}
                            {warning.times === 1 ? "time" : "times"} per {warning.per}{" "}
                            {warning.periodUnit}
                            {warning.per === 1 ? "" : "s"} per client. There{" "}
                            {warning.previousUses === 1 ? "is" : "are"} already{" "}
                            {warning.previousUses} qualifying{" "}
                            {warning.previousUses === 1 ? "visit" : "visits"} in this period.
                          </li>
                        ))}
                      </ul>
                      <p>You can still continue and submit this visit.</p>
                    </div>
                  </Notice>
                )}

                {administrationsField?.isVisible && (
                  <fieldset class="space-y-4 border-t border-slate-200 pt-5">
                    <legend class="text-lg font-semibold text-slate-900">
                      {administrationsField.label}
                    </legend>
                    <p class="text-sm text-slate-600">
                      Record each service and quantity provided to the selected client.
                    </p>
                    <div class="space-y-4">
                      {visit.administrations.map((administration) => {
                        const service = serviceById.get(administration.serviceId);
                        return (
                          <div
                            class="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 p-2"
                            key={administration.serviceId}
                          >
                            <div class="min-w-48 flex-1 space-y-1">
                              <p class="font-medium text-slate-900">
                                {service?.name ?? administration.serviceName}
                                {service && !service.active ? " · inactive" : ""}
                              </p>
                              <label class="block space-y-0.5">
                                <span class="text-xs font-medium text-slate-700">Comments</span>
                                <textarea
                                  aria-label={`Comments for ${administration.serviceName}`}
                                  class="w-full rounded-md border border-slate-300 px-1.5 py-0.5 text-sm"
                                  maxLength={2000}
                                  onInput={(event) =>
                                    setVisit((current) => ({
                                      ...current,
                                      administrations: current.administrations.map((item) =>
                                        item.serviceId === administration.serviceId
                                          ? { ...item, comments: event.currentTarget.value }
                                          : item,
                                      ),
                                    }))
                                  }
                                  rows={8}
                                  value={administration.comments ?? ""}
                                />
                              </label>
                            </div>
                            <div class="min-w-32 flex-1">
                              <ConfiguredFieldRenderer
                                field={quantityField}
                                value={administration.quantity}
                                onChange={(value) =>
                                  updateServiceQuantity(
                                    administration.serviceId,
                                    typeof value === "number" ? value : 0,
                                  )
                                }
                              />
                            </div>
                            <Button
                              variant="danger-outline"
                              size="icon"
                              aria-label="Remove service"
                              onClick={() => removeService(administration.serviceId)}
                              type="button"
                            >
                              <Trash2 aria-hidden="true" size={18} />
                            </Button>
                            <div class="grid w-full gap-3 sm:grid-cols-2">
                              <ConfiguredCustomFields
                                fields={administrationFields}
                                values={administration.customFields}
                                onChange={(customFields) =>
                                  updateAdministrationCustomFields(
                                    administration.serviceId,
                                    customFields,
                                  )
                                }
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {serviceField?.isVisible && (
                      <div class="flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4">
                        <div class="min-w-56 flex-1">
                          <EntityPicker<ServiceDefinition>
                            emptyMessage="No services found."
                            getId={(service) => service.id}
                            getLabel={(service) =>
                              `${service.name}${service.active ? "" : " · inactive"}`
                            }
                            label={serviceField.label}
                            loadById={getServiceDefinition}
                            loadPage={loadServicePage}
                            onSelect={(service) => setPendingServiceId(service.id)}
                            selected={
                              pendingService
                                ? {
                                    id: pendingService.id,
                                    label: `${pendingService.name}${pendingService.active ? "" : " · inactive"}`,
                                  }
                                : null
                            }
                            selectedItems={visit.administrations.map((administration) => {
                              const service = serviceById.get(administration.serviceId);
                              return {
                                id: administration.serviceId,
                                label: service?.name ?? administration.serviceName,
                              };
                            })}
                          />
                        </div>
                        <div class="w-32">
                          <ConfiguredFieldRenderer
                            field={quantityField}
                            value={pendingQuantity}
                            onChange={(value) =>
                              setPendingQuantity(typeof value === "number" && value > 0 ? value : 1)
                            }
                          />
                        </div>
                        <Button
                          variant="secondary"
                          size="icon"
                          aria-label="Add service"
                          disabled={!pendingServiceId}
                          onClick={addService}
                          type="button"
                        >
                          <Plus aria-hidden="true" size={18} />
                        </Button>
                      </div>
                    )}
                  </fieldset>
                )}

                {!visit.clientId && (
                  <p class="text-sm font-medium text-amber-800">Select a client for this visit.</p>
                )}
                <div class="grid gap-3 sm:grid-cols-2">
                  <ConfiguredCustomFields
                    fields={fields}
                    values={visit.customFields}
                    onChange={(customFields) =>
                      setVisit((current) => ({ ...current, customFields }))
                    }
                  />
                </div>
              </section>
              <Button variant="primary" disabled={busy || !visit.clientId} type="submit">
                {busy ? "Saving…" : isEditing ? "Save changes" : "Create visit"}
              </Button>
            </form>
          )}
          {!loading && loadedVisit && <AuditMetadata audit={loadedVisit} label="Visit" />}
        </AdminCard>
        {visitId && loadedVisit && !loading && (
          <DangerZone
            buttonLabel="Delete visit"
            className="mt-6 max-w-4xl"
            description="The visit's service records will also be deleted."
            disabled={busy}
            onDelete={() => void handleDelete()}
          />
        )}
      </div>
      {visitId && loadedVisit && !loading && (
        <div
          aria-labelledby="visit-notes-files-tab"
          hidden={activeTab !== "notes-files"}
          id="visit-notes-files-panel"
          role="tabpanel"
        >
          {activeTab === "notes-files" && (
            <EntityNotesAndFilesPanel entityId={visitId} entityType="visit" />
          )}
        </div>
      )}
    </>
  );
}

function clientSelection(client: Person): EntitySelection {
  return { id: client.id, label: formatName(client), description: clientDescription(client) };
}

function volunteerSelection(volunteer: Person): EntitySelection {
  return { id: volunteer.id, label: formatName(volunteer) };
}

function clientDescription(client: Person): string {
  return [client.legacyId ? `Legacy ID ${client.legacyId}` : ""].filter(Boolean).join(" · ");
}
