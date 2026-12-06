import type { TargetedEvent } from "preact";
import { useCallback, useEffect, useState } from "preact/hooks";
import {
  Button,
  ConfiguredFieldRenderer,
  Notice,
  VisitEntryFields,
} from "@thecaringplace/open-pantry-ui";
import {
  formatName,
  visitStatusSchema,
  type Person,
  type ServiceDefinition,
  type Visit,
  type VisitEligibilityResponse,
} from "@thecaringplace/open-pantry-contracts";
import { getCurrentPerson, getPerson, listPeopleByRolePage } from "../people/api.js";
import { listServiceDefinitions } from "../services/api.js";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { AdminCard } from "../components/AdminCard.js";
import { DangerZone } from "../components/DangerZone.js";
import { EntityPicker, type EntitySelection } from "../components/EntityPicker.js";
import { PageHeading } from "../components/PageHeading.js";
import { VolunteerPerformerField } from "../components/VolunteerPerformerField.js";
import { EntityNotesAndFilesPanel } from "../components/EntityNotesAndFilesPanel.js";
import { useFormFields } from "../fields/useFormFields.js";
import { createVisit, deleteVisit, getVisit, getVisitEligibility, updateVisit } from "./api.js";
import { useRecentItem } from "../home/useRecentItem.js";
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
  const [visit, setVisit] = useState<Visit>(emptyVisit);
  const [loadedVisit, setLoadedVisit] = useState<Visit | null>(null);
  const [selectedClient, setSelectedClient] = useState<EntitySelection | null>(null);
  const [selectedRunner, setSelectedRunner] = useState<EntitySelection | null>(null);
  const [services, setServices] = useState<ServiceDefinition[]>([]);
  const [loading, setLoading] = useState(isEditing || Boolean(initialClientId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    const request = { active: true };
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
        if (!request.active) {
          return;
        }
        setServices(loadedServices);
        if (visitResult) {
          setLoadedVisit(visitResult);
          setVisit(visitResult);
          setSelectedClient({ id: visitResult.clientId, label: "Resolving client…" });
          if (!visitResult.performedByVolunteerId) {
            setSelectedRunner(null);
          } else if (visitVolunteer) {
            setSelectedRunner(volunteerSelection(visitVolunteer));
          } else {
            setSelectedRunner({
              id: visitResult.performedByVolunteerId,
              label: "Resolving volunteer…",
            });
          }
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
        if (request.active) {
          setError(reason instanceof Error ? reason.message : "Unable to load visit details.");
        }
      } finally {
        if (request.active) {
          setLoading(false);
        }
      }
    })();
    return () => {
      request.active = false;
    };
  }, [canManageOperations, initialClientId, visitId]);

  const selectedServiceIdsKey = [
    ...new Set(visit.administrations.map(({ serviceId }) => serviceId)),
  ].join("\u001f");

  useEffect(() => {
    const serviceIds = selectedServiceIdsKey ? selectedServiceIdsKey.split("\u001f") : [];
    const request = { active: true };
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
          if (request.active) {
            setEligibilityWarnings(ineligibleCategories);
          }
          return ineligibleCategories;
        })
        .catch((reason: unknown) => {
          if (request.active) {
            setEligibilityWarnings([]);
            setEligibilityError(
              reason instanceof Error ? reason.message : "Unable to check service eligibility.",
            );
          }
        })
        .finally(() => {
          if (request.active) {
            setEligibilityLoading(false);
          }
        });
    }

    return () => {
      request.active = false;
    };
  }, [selectedServiceIdsKey, visit.clientId, visit.occurredAt, visitId]);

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

  const performerField = fieldsByKey.get("performedByVolunteerId");
  const clientField = fieldsByKey.get("clientId");

  const hasVisitTabs = Boolean(visitId && loadedVisit && !loading);

  return (
    <>
      <PageHeading title={isEditing ? "Edit visit" : "Add visit"} />
      {hasVisitTabs && (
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
        aria-labelledby={hasVisitTabs ? "visit-details-tab" : undefined}
        hidden={hasVisitTabs && activeTab !== "details"}
        id={hasVisitTabs ? "visit-details-panel" : undefined}
        role={hasVisitTabs ? "tabpanel" : undefined}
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
              <section aria-labelledby="visit-administration-heading" class="space-y-5">
                <h2 class="text-lg font-semibold text-slate-900" id="visit-administration-heading">
                  Visit administration
                </h2>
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
                {performerField?.isVisible && (
                  <VolunteerPerformerField
                    canManageOperations={canManageOperations}
                    label={performerField.label}
                    loadById={getPerson}
                    loadPage={loadVolunteerPage}
                    onSelect={(volunteer) => {
                      setSelectedRunner(volunteerSelection(volunteer));
                      setVisit((current) => ({ ...current, performedByVolunteerId: volunteer.id }));
                    }}
                    selected={selectedRunner}
                    unassignedLabel="No linked volunteer record"
                  />
                )}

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

              <VisitEntryFields
                administrationFields={administrationFields}
                onChange={(patch) => setVisit((current) => ({ ...current, ...patch }))}
                services={services}
                value={visit}
                visitFields={fields}
              />

              <section class="space-y-4">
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

                {!visit.clientId && (
                  <p class="text-sm font-medium text-amber-800">Select a client for this visit.</p>
                )}
              </section>
              <Button variant="primary" disabled={busy || !visit.clientId} type="submit">
                {getSaveButtonLabel(busy, isEditing)}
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

function getSaveButtonLabel(busy: boolean, isEditing: boolean): string {
  if (busy) {
    return "Saving…";
  }
  if (isEditing) {
    return "Save changes";
  }
  return "Create visit";
}

function volunteerSelection(volunteer: Person): EntitySelection {
  return { id: volunteer.id, label: formatName(volunteer) };
}

function clientDescription(client: Person): string {
  return [client.legacyId ? `Legacy ID ${client.legacyId}` : ""].filter(Boolean).join(" · ");
}
