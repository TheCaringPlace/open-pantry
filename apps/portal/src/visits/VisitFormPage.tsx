import type { TargetedEvent } from "preact";
import { route } from "preact-router";
import { useToast } from "../components/ToastProvider.js";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { getQueryError } from "@thecaringplace/open-pantry-query";
import {
  ErrorContent,
  Button,
  ConfiguredFieldRenderer,
  Notice,
  VisitEntryFields,
  ErrorNotice,
} from "@thecaringplace/open-pantry-ui";
import {
  formatName,
  visitStatusSchema,
  type Person,
  type ServiceDefinition,
  type Visit,
  type VisitInput,
} from "@thecaringplace/open-pantry-contracts";
import { getCurrentPerson, getPerson, listPeopleByRolePage } from "../people/api.js";
import { listServiceDefinitions } from "../services/api.js";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { AdminCard } from "../components/AdminCard.js";
import { orderAdministrationIndex, VisitOrderDetails } from "./VisitOrderDetails.js";
import { DangerZone } from "../components/DangerZone.js";
import { EntityPicker, type EntitySelection } from "../components/EntityPicker.js";
import { PageHeading } from "../components/PageHeading.js";
import { VolunteerPerformerField } from "../components/VolunteerPerformerField.js";
import { volunteerSelection } from "../components/VolunteerPicker.js";
import { EntityNotesAndFilesPanel } from "../components/EntityNotesAndFilesPanel.js";
import { useFormFields } from "../fields/useFormFields.js";
import { createVisit, deleteVisit, getVisit, getVisitEligibility, updateVisit } from "./api.js";
import { useRecentItem } from "../home/useRecentItem.js";
import VisitReadOnlyPage from "./VisitReadOnlyPage.js";
import { usePortalAuth } from "../auth/PortalAuthContext.js";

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

export default function VisitFormPage({
  visitId,
  personId,
}: {
  visitId?: string;
  personId?: string;
}) {
  const canWriteContent = usePortalAuth().hasPermission("writeContent");
  if (!canWriteContent && visitId) {
    return <VisitReadOnlyPage visitId={visitId} />;
  }
  return <VisitEditorPage {...(visitId ? { visitId } : {})} {...(personId ? { personId } : {})} />;
}

function VisitEditorPage({ visitId, personId }: { visitId?: string; personId?: string }) {
  const canManageOperations = usePortalAuth().hasPermission("manageOperations");
  const showToast = useToast();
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
  const initialClientId = isEditing ? null : (personId ?? null);
  const loadClientPage = useCallback(
    (query: Parameters<typeof listPeopleByRolePage>[0]) => listPeopleByRolePage(query, "client"),
    [],
  );
  const [visit, setVisit] = useState<Visit>(emptyVisit);
  const [loadedVisit, setLoadedVisit] = useState<Visit | null>(null);
  const [selectedClient, setSelectedClient] = useState<EntitySelection | null>(null);
  const [selectedRunner, setSelectedRunner] = useState<EntitySelection | null>(null);
  const [services, setServices] = useState<ServiceDefinition[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const [activeTab, setActiveTab] = useState<"details" | "notes-files">("details");
  const initializedForRef = useRef<string | null>(null);
  const queryClient = useQueryClient();
  const servicesQuery = useQuery({
    queryKey: ["service-definitions"],
    queryFn: listServiceDefinitions,
  });
  const visitQuery = useQuery({
    queryKey: ["visits", visitId],
    queryFn: () => getVisit(visitId ?? ""),
    enabled: visitId !== undefined,
  });
  const initialClientQuery = useQuery({
    queryKey: ["people", "clients", initialClientId],
    queryFn: () => getPerson(initialClientId ?? ""),
    enabled: Boolean(initialClientId && !visitId),
  });
  const ownVolunteerQuery = useQuery({
    queryKey: ["current-person"],
    queryFn: getCurrentPerson,
    enabled: !visitId && !canManageOperations,
  });
  const visitVolunteerQuery = useQuery({
    queryKey: ["people", "volunteers", visitQuery.data?.performedByVolunteerId],
    queryFn: () => getPerson(visitQuery.data?.performedByVolunteerId ?? "").catch(() => null),
    enabled: Boolean(visitQuery.data?.performedByVolunteerId && !canManageOperations),
  });
  const saveMutation = useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: VisitInput }) =>
      id ? updateVisit(id, input) : createVisit(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["visits"] });
    },
  });
  const deleteMutation = useMutation({
    mutationFn: deleteVisit,
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: ["visits"] }),
  });

  useEffect(() => {
    setActiveTab("details");
  }, [visitId]);

  const loading =
    servicesQuery.isPending ||
    (visitId !== undefined && visitQuery.isPending) ||
    (Boolean(initialClientId && !visitId) && initialClientQuery.isPending) ||
    (!visitId && !canManageOperations && ownVolunteerQuery.isPending) ||
    (Boolean(visitQuery.data?.performedByVolunteerId && !canManageOperations) &&
      visitVolunteerQuery.isPending);

  useEffect(() => {
    const key = visitId ?? initialClientId ?? "new";
    if (initializedForRef.current === key) {
      return;
    }
    if (
      servicesQuery.isError ||
      visitQuery.isError ||
      initialClientQuery.isError ||
      ownVolunteerQuery.isError
    ) {
      const failure =
        servicesQuery.error ??
        visitQuery.error ??
        initialClientQuery.error ??
        ownVolunteerQuery.error;
      setError(failure instanceof Error ? failure : "Unable to load visit details.");
      return;
    }
    if (!servicesQuery.data || loading) {
      return;
    }
    const visitResult = visitQuery.data;
    const initialClient = initialClientQuery.data;
    const ownVolunteer = ownVolunteerQuery.data;
    const visitVolunteer = visitVolunteerQuery.data;
    initializedForRef.current = key;
    setServices(servicesQuery.data);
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
  }, [
    canManageOperations,
    initialClientId,
    initialClientQuery.data,
    initialClientQuery.error,
    initialClientQuery.isError,
    loading,
    ownVolunteerQuery.data,
    ownVolunteerQuery.error,
    ownVolunteerQuery.isError,
    servicesQuery.data,
    servicesQuery.error,
    servicesQuery.isError,
    visitId,
    visitQuery.data,
    visitQuery.error,
    visitQuery.isError,
    visitVolunteerQuery.data,
  ]);

  const selectedServiceIdsKey = [
    ...new Set(visit.administrations.map(({ serviceId }) => serviceId)),
  ].join("\u001f");

  const eligibilityServiceIds = selectedServiceIdsKey ? selectedServiceIdsKey.split("\u001f") : [];
  const eligibilityQuery = useQuery({
    queryKey: ["visit-eligibility", visit.clientId, visit.occurredAt, eligibilityServiceIds],
    queryFn: () =>
      getVisitEligibility({
        clientId: visit.clientId,
        occurredAt: visit.occurredAt,
        serviceIds: eligibilityServiceIds,
      }),
    enabled: !visitId && Boolean(visit.clientId && eligibilityServiceIds.length),
  });
  const eligibilityWarnings = eligibilityQuery.data?.ineligibleCategories ?? [];
  const eligibilityLoading = eligibilityQuery.isPending && eligibilityQuery.isEnabled;
  const eligibilityError = getQueryError(
    eligibilityQuery.error,
    eligibilityQuery.isError,
    "Unable to check service eligibility.",
  );

  async function handleSubmit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const occurredAt = new Date(visit.occurredAt);
      if (Number.isNaN(occurredAt.getTime())) {
        throw new Error("Enter a valid visit date and time.");
      }
      const input: VisitInput = {
        status: visit.status,
        legacyId: visit.legacyId,
        clientId: visit.clientId,
        occurredAt: occurredAt.toISOString(),
        performedByVolunteerId: visit.performedByVolunteerId,
        clientSnapshot: visit.clientSnapshot
          ? { ...visit.clientSnapshot, incomeBand: visit.clientSnapshot.incomeBand ?? null }
          : visit.clientSnapshot,
        administrations: visit.administrations.map(({ comments, ...administration }) => ({
          ...administration,
          ...(comments !== undefined ? { comments } : {}),
        })),
        customFields: visit.customFields,
      };
      await saveMutation.mutateAsync({ ...(visitId ? { id: visitId } : {}), input });
      showToast(visitId ? "Visit saved." : "Visit created.");
      route("/portal/visits");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to save this visit.");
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
      await deleteMutation.mutateAsync(visitId);
      showToast("Visit deleted.");
      route("/portal/visits");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to delete this visit.");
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
            <ErrorNotice error={error ?? fieldsError ?? administrationFieldsError} />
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
                    label={performerField.label}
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
                    queryKey={["people", "clients"]}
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
                administrationDetails={
                  loadedVisit?.order
                    ? {
                        index: orderAdministrationIndex({
                          order: loadedVisit.order,
                          administrations: visit.administrations,
                        }),
                        content: <VisitOrderDetails order={loadedVisit.order} />,
                      }
                    : undefined
                }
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
                    <div class="min-w-0 space-y-1">
                      <p>Unable to check service eligibility. You can still submit this visit.</p>
                      <ErrorContent error={eligibilityError} />
                    </div>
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

function clientDescription(client: Person): string {
  return [client.legacyId ? `Legacy ID ${client.legacyId}` : ""].filter(Boolean).join(" · ");
}
