import { useCallback, useEffect, useState } from "preact/hooks";
import { Plus, Trash2 } from "lucide-preact";
import {
  calculateMonthlyTotal,
  formatName,
  visitStatusSchema,
  type ClientVisitSnapshot,
  type Facility,
  type Person,
  type ServiceDefinition,
  type Visit,
  type VisitIncomeBandPreviewResponse,
  type VisitEligibilityResponse,
} from "@thecaringplace/open-pantry-contracts";
import { Button, Notice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { EntityPicker, type EntitySelection } from "../components/EntityPicker.js";
import { ConfiguredCustomFields, ConfiguredFieldRenderer } from "../fields/ConfiguredFields.js";
import type { FormField } from "../fields/api.js";
import { useFormFields } from "../fields/useFormFields.js";
import { getFacility, listFacilitiesPage } from "../facilities/api.js";
import { getPerson, listPeopleByRolePage } from "../people/api.js";
import { toIsoDateTime, toLocalDateTimeInput } from "../shared/date-time.js";
import {
  getServiceDefinition,
  listServiceDefinitions,
  listServiceDefinitionsPage,
} from "../services/api.js";
import { IncomeExpenseEditor } from "./PersonFieldEditors.js";
import VisitsPage from "../visits/VisitsPage.js";
import { EntityNotesAndFilesPanel } from "../components/EntityNotesAndFilesPanel.js";
import {
  createVisit,
  getVisit,
  getVisitEligibility,
  previewVisitIncomeBand,
  updateVisit,
} from "../visits/api.js";

const emptyVisit: Visit = {
  id: "",
  occurredAt: new Date().toISOString(),
  performedByVolunteerId: null,
  status: "completed",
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

export function ClientVisitsEditor({
  client,
  initialVisitId,
  canManageOperations,
  canManageUsers,
  canWriteContent,
  personFields,
  onPersonUpdated,
  onRouteVisitChange,
}: {
  client: Person;
  initialVisitId?: string;
  canManageOperations: boolean;
  canManageUsers: boolean;
  canWriteContent: boolean;
  personFields: FormField[];
  onPersonUpdated: () => Promise<void>;
  onRouteVisitChange: (visitId: string | null) => void;
}) {
  const {
    fields: visitFields,
    fieldsByKey: visitFieldsByKey,
    loading: visitFieldsLoading,
    error: visitFieldsError,
  } = useFormFields("visit");
  const {
    fields: administrationFields,
    fieldsByKey: administrationFieldsByKey,
    loading: administrationFieldsLoading,
    error: administrationFieldsError,
  } = useFormFields("service_administration");
  const [visit, setVisit] = useState<Visit | null>(null);
  const [selectedVisitId, setSelectedVisitId] = useState<string | null>(null);
  const [visitTab, setVisitTab] = useState<"details" | "notes-files">("details");
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadingVisit, setLoadingVisit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [services, setServices] = useState<ServiceDefinition[]>([]);
  const [pendingServiceId, setPendingServiceId] = useState("");
  const [pendingQuantity, setPendingQuantity] = useState(1);
  const [eligibilityWarnings, setEligibilityWarnings] = useState<
    VisitEligibilityResponse["ineligibleCategories"]
  >([]);
  const [eligibilityError, setEligibilityError] = useState<string | null>(null);
  const [eligibilityLoading, setEligibilityLoading] = useState(false);
  const [facilitySelection, setFacilitySelection] = useState<EntitySelection | null>(null);
  const [selectedVolunteer, setSelectedVolunteer] = useState<EntitySelection | null>(null);
  const [incomeBandPreview, setIncomeBandPreview] = useState<VisitIncomeBandPreviewResponse | null>(
    null,
  );
  const [incomeBandPreviewLoading, setIncomeBandPreviewLoading] = useState(false);
  const [incomeBandPreviewError, setIncomeBandPreviewError] = useState<string | null>(null);
  const loadFacilityPage = useCallback(
    (query: Parameters<typeof listFacilitiesPage>[0]) => listFacilitiesPage(query),
    [],
  );
  const loadServicePage = useCallback(
    (query: Parameters<typeof listServiceDefinitionsPage>[0]) => listServiceDefinitionsPage(query),
    [],
  );
  const loadVolunteerPage = useCallback(
    (query: Parameters<typeof listPeopleByRolePage>[0]) => listPeopleByRolePage(query, "volunteer"),
    [],
  );

  const updateVisitPath = useCallback(
    (visitId: string | null, updateParent = true) => {
      const path = `/portal/people/${encodeURIComponent(client.id)}/visits/${visitId ? encodeURIComponent(visitId) : "new"}`;
      if (window.location.pathname !== path) {
        window.history.pushState({}, "", path);
      }
      if (updateParent) {
        onRouteVisitChange(visitId ?? "new");
      }
    },
    [client.id, onRouteVisitChange],
  );

  const startNewVisit = useCallback(
    (updatePath = true) => {
      const now = new Date().toISOString();
      setSelectedVisitId(null);
      setVisitTab("details");
      setVisit({
        ...emptyVisit,
        id: "",
        clientId: client.id,
        occurredAt: now,
        clientSnapshot: snapshotFromPerson(client),
      });
      setFacilitySelection(
        client.facilityId ? { id: client.facilityId, label: "Resolving facility…" } : null,
      );
      setSelectedVolunteer(null);
      setError(null);
      if (updatePath) {
        updateVisitPath(null);
      }
    },
    [client, updateVisitPath],
  );

  useEffect(() => {
    if (initialVisitId === "new") {
      startNewVisit(false);
    } else if (initialVisitId) {
      setSelectedVisitId(initialVisitId);
      setVisitTab("details");
      setVisit(null);
    } else {
      setSelectedVisitId(null);
      setVisitTab("details");
      setVisit(null);
    }
  }, [initialVisitId, startNewVisit]);

  useEffect(() => {
    let active = true;
    void listServiceDefinitions()
      .then((loaded) => {
        if (active) {
          setServices(loaded);
        }
        return loaded;
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Unable to load services.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!selectedVisitId) {
      setLoadingVisit(false);
      return () => {
        active = false;
      };
    }
    setLoadingVisit(true);
    setError(null);
    void getVisit(selectedVisitId)
      .then((loaded) => {
        if (active) {
          if (loaded.clientId !== client.id) {
            throw new Error("This visit does not belong to this client.");
          }
          setVisit({
            ...loaded,
            clientSnapshot: loaded.clientSnapshot ?? snapshotFromPerson(client),
          });
        }
        return loaded;
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Unable to load this visit.");
        }
      })
      .finally(() => {
        if (active) {
          setLoadingVisit(false);
        }
      });
    return () => {
      active = false;
    };
  }, [client, selectedVisitId]);

  useEffect(() => {
    let active = true;
    const volunteerId = visit?.performedByVolunteerId;
    if (!volunteerId) {
      setSelectedVolunteer(null);
      return () => {
        active = false;
      };
    }
    setSelectedVolunteer({ id: volunteerId, label: "Resolving volunteer…" });
    void getPerson(volunteerId)
      .then((volunteer) => {
        if (active) {
          setSelectedVolunteer({ id: volunteer.id, label: formatName(volunteer) });
        }
        return volunteer;
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [visit?.performedByVolunteerId]);

  const serviceIdsKey =
    visit?.administrations.map(({ serviceId }) => serviceId).join("\u001f") ?? "";
  useEffect(() => {
    const serviceIds = serviceIdsKey ? [...new Set(serviceIdsKey.split("\u001f"))] : [];
    let active = true;
    if (visit?.id === undefined || visit.id || serviceIds.length === 0) {
      setEligibilityWarnings([]);
      setEligibilityError(null);
      setEligibilityLoading(false);
      return () => {
        active = false;
      };
    }
    setEligibilityLoading(true);
    setEligibilityError(null);
    void getVisitEligibility({
      clientId: client.id,
      occurredAt: visit.occurredAt,
      serviceIds,
    })
      .then(({ ineligibleCategories }) => {
        if (active) {
          setEligibilityWarnings(ineligibleCategories);
        }
        return ineligibleCategories;
      })
      .catch((cause: unknown) => {
        if (active) {
          setEligibilityError(
            cause instanceof Error ? cause.message : "Unable to check service eligibility.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setEligibilityLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [client.id, serviceIdsKey, visit?.id, visit?.occurredAt]);

  useEffect(() => {
    let active = true;
    const facilityId = visit?.clientSnapshot?.facilityId;
    if (!facilityId) {
      setFacilitySelection(null);
      return () => {
        active = false;
      };
    }
    setFacilitySelection((current) =>
      current?.id === facilityId ? current : { id: facilityId, label: "Resolving facility…" },
    );
    void getFacility(facilityId)
      .then((facility) => {
        if (active) {
          setFacilitySelection({ id: facility.id, label: facility.name || facility.id });
        }
        return facility;
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [visit?.clientSnapshot?.facilityId]);

  const snapshot = visit?.clientSnapshot ?? null;
  const monthlyIncomeTotal = calculateMonthlyTotal(
    (snapshot?.income ?? []).map(({ amount }) => amount),
  );
  const monthlyExpenseTotal = calculateMonthlyTotal(
    (snapshot?.expense ?? []).map(({ amount }) => amount),
  );
  const householdSize =
    1 + (snapshot?.householdMembers.filter((member) => member.active).length ?? 0);
  const hasSnapshot = snapshot !== null;
  const currencyFormatter = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: incomeBandPreview?.currency ?? "USD",
  });
  const incomeBracketLabel = incomeBandPreviewLoading
    ? "Calculating…"
    : incomeBandPreviewError
      ? "Unavailable"
      : incomeBandPreview
        ? (incomeBandPreview.incomeBand?.label ?? "No matching bracket")
        : "—";

  useEffect(() => {
    let active = true;
    if (!hasSnapshot) {
      setIncomeBandPreview(null);
      setIncomeBandPreviewLoading(false);
      setIncomeBandPreviewError(null);
      return () => {
        active = false;
      };
    }

    setIncomeBandPreviewLoading(true);
    setIncomeBandPreviewError(null);
    const timeout = window.setTimeout(() => {
      void previewVisitIncomeBand({ monthlyIncomeTotal, householdSize })
        .then((preview) => {
          if (active) {
            setIncomeBandPreview(preview);
          }
          return undefined;
        })
        .catch((cause: unknown) => {
          if (active) {
            setIncomeBandPreviewError(
              cause instanceof Error ? cause.message : "Unable to calculate income bracket.",
            );
          }
        })
        .finally(() => {
          if (active) {
            setIncomeBandPreviewLoading(false);
          }
        });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [hasSnapshot, householdSize, monthlyIncomeTotal]);

  const serviceById = new Map(services.map((service) => [service.id, service]));
  const pendingService = services.find(({ id }) => id === pendingServiceId);
  const incomeField = personFields.find(({ key }) => key === "income");
  const expenseField = personFields.find(({ key }) => key === "expense");
  const occurredAtField = visitFieldsByKey.get("occurredAt");
  const statusField = visitFieldsByKey.get("status");
  const performerField = visitFieldsByKey.get("performedByVolunteerId");
  const visitLegacyIdField = visitFieldsByKey.get("legacyId");
  const quantityField = administrationFieldsByKey.get("quantity");
  const serviceField = administrationFieldsByKey.get("serviceId");

  function updateVisitValue(update: Partial<Visit>) {
    setVisit((current) => (current ? { ...current, ...update } : current));
  }

  function updateSnapshot(update: Partial<ClientVisitSnapshot>) {
    setVisit((current) =>
      current?.clientSnapshot
        ? {
            ...current,
            clientSnapshot: {
              ...current.clientSnapshot,
              ...update,
            },
          }
        : current,
    );
  }

  function addService() {
    const service = services.find(({ id }) => id === pendingServiceId);
    if (
      !service ||
      !visit ||
      visit.administrations.some(({ serviceId }) => serviceId === service.id)
    ) {
      return;
    }
    updateVisitValue({
      administrations: [
        ...visit.administrations,
        {
          serviceId: service.id,
          serviceName: service.name,
          quantity: pendingQuantity,
          comments: "",
          customFields: {},
        },
      ],
    });
    setPendingServiceId("");
    setPendingQuantity(1);
  }

  async function copyVisit(visitId: string) {
    setLoadingVisit(true);
    setError(null);
    try {
      const source = await getVisit(visitId);
      if (source.clientId !== client.id) {
        throw new Error("This visit does not belong to this client.");
      }
      const sourceSnapshot = source.clientSnapshot ?? snapshotFromPerson(client);
      const now = new Date().toISOString();
      setSelectedVisitId(null);
      setVisitTab("details");
      setVisit({
        ...source,
        id: "",
        occurredAt: now,
        status: "completed",
        createdBy: null,
        createdAt: now,
        updatedBy: null,
        updatedAt: now,
        administrations: source.administrations.map((item) => ({
          ...item,
          customFields: { ...item.customFields },
        })),
        clientSnapshot: {
          ...sourceSnapshot,
          income: sourceSnapshot.income.map((item) => ({ ...item })),
          expense: sourceSnapshot.expense.map((item) => ({ ...item })),
          documentation: [...sourceSnapshot.documentation],
          householdMembers: sourceSnapshot.householdMembers.map((member) => ({ ...member })),
        },
        customFields: { ...source.customFields },
      });
      updateVisitPath(null, false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to copy this visit.");
    } finally {
      setLoadingVisit(false);
    }
  }

  async function saveVisit(event: SubmitEvent) {
    event.preventDefault();
    if (!visit || !snapshot) {
      return;
    }
    const date = new Date(visit.occurredAt);
    if (Number.isNaN(date.getTime())) {
      setError("Enter a valid visit date and time.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const input = {
        occurredAt: date.toISOString(),
        performedByVolunteerId: visit.performedByVolunteerId,
        status: visit.status,
        legacyId: visit.legacyId,
        clientId: client.id,
        administrations: visit.administrations.map((administration) => ({
          ...administration,
          comments: administration.comments ?? "",
        })),
        clientSnapshot: { ...snapshot, incomeBand: snapshot.incomeBand ?? null },
        customFields: visit.customFields,
      };
      const saved = visit.id ? await updateVisit(visit.id, input) : await createVisit(input);
      setVisit(saved);
      setSelectedVisitId(saved.id);
      updateVisitPath(saved.id);
      setRefreshKey((current) => current + 1);
      await onPersonUpdated();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save this visit.");
    } finally {
      setSaving(false);
    }
  }

  function renderSnapshotField(
    fieldKey:
      | "facilityId"
      | "intakeDate"
      | "referralSource"
      | "presentingNeed"
      | "foodStampStatus"
      | "documentation",
  ) {
    const field = personFields.find(({ key }) => key === fieldKey);
    if (!field || !snapshot) {
      return null;
    }
    if (fieldKey === "facilityId") {
      return (
        <EntityPicker<Facility>
          emptyMessage="No facilities found."
          getId={(facility) => facility.id}
          getLabel={(facility) => facility.name || facility.id}
          label={field.label}
          loadById={getFacility}
          loadPage={loadFacilityPage}
          onClear={() => {
            setFacilitySelection(null);
            updateSnapshot({ facilityId: null });
          }}
          onSelect={(facility) => {
            setFacilitySelection({ id: facility.id, label: facility.name || facility.id });
            updateSnapshot({ facilityId: facility.id });
          }}
          selected={facilitySelection}
        />
      );
    }
    if (fieldKey === "documentation") {
      return (
        <fieldset class="space-y-2">
          <legend class="text-sm font-semibold text-slate-700">{field.label}</legend>
          <div class="space-y-1">
            {field.options.map((option) => (
              <label class="flex items-center gap-2 text-sm text-slate-700" key={option.value}>
                <input
                  checked={snapshot.documentation.includes(option.value)}
                  class="h-4 w-4 accent-brand-primary"
                  onChange={(event) => {
                    const selected = new Set(snapshot.documentation);
                    if (event.currentTarget.checked) {
                      selected.add(option.value);
                    } else {
                      selected.delete(option.value);
                    }
                    updateSnapshot({
                      documentation: field.options
                        .map(({ value: optionValue }) => optionValue)
                        .filter((optionValue) => selected.has(optionValue)),
                    });
                  }}
                  type="checkbox"
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      );
    }
    let value: string | null;
    switch (fieldKey) {
      case "intakeDate":
        value = snapshot.intakeDate;
        break;
      case "referralSource":
        value = snapshot.referralSource;
        break;
      case "presentingNeed":
        value = snapshot.presentingNeed;
        break;
      case "foodStampStatus":
        value = snapshot.foodStampStatus;
        break;
      default:
        return null;
    }
    return (
      <ConfiguredFieldRenderer
        field={field}
        value={value}
        onChange={(next) =>
          updateSnapshotTextField(fieldKey, typeof next === "string" ? next : null)
        }
      />
    );
  }

  function updateSnapshotTextField(
    key: "intakeDate" | "referralSource" | "presentingNeed" | "foodStampStatus",
    value: string | null,
  ) {
    switch (key) {
      case "intakeDate":
        updateSnapshot({ intakeDate: value });
        break;
      case "referralSource":
        updateSnapshot({ referralSource: value });
        break;
      case "presentingNeed":
        updateSnapshot({ presentingNeed: value });
        break;
      case "foodStampStatus":
        updateSnapshot({ foodStampStatus: value });
        break;
    }
  }

  return (
    <div class="grid gap-4 lg:grid-cols-[minmax(12rem,0.8fr)_minmax(0,2fr)]">
      <aside class="min-w-0">
        <VisitsPage
          key={refreshKey}
          canManageOperations={canManageOperations}
          canManageUsers={canManageUsers}
          canWriteContent={canWriteContent}
          clientId={client.id}
          onCreateVisit={startNewVisit}
          onCopyVisit={(id) => void copyVisit(id)}
          onSelectVisit={(id) => {
            if (id !== selectedVisitId) {
              setSelectedVisitId(id);
              setVisitTab("details");
              setVisit(null);
            }
            updateVisitPath(id);
          }}
          selectedVisitId={selectedVisitId}
        />
      </aside>
      <section aria-label="Visit editor" class="min-w-0 space-y-4">
        {!visit && !loadingVisit ? (
          error ? (
            <Notice role="alert" tone="warning">
              {error}
            </Notice>
          ) : (
            <div class="rounded-lg border border-slate-200 p-4 text-sm text-slate-600">
              Select a visit date or add a visit.
            </div>
          )
        ) : loadingVisit || visitFieldsLoading || administrationFieldsLoading ? (
          <p class="text-slate-600">Loading visit…</p>
        ) : visit ? (
          <>
            {visit.id && (
              <div
                aria-label="Visit sections"
                class="flex flex-wrap border-b border-slate-200"
                role="tablist"
              >
                <Button
                  aria-controls="client-visit-details-panel"
                  aria-selected={visitTab === "details"}
                  id="client-visit-details-tab"
                  onClick={() => setVisitTab("details")}
                  role="tab"
                  type="button"
                  variant="tab"
                >
                  Details
                </Button>
                <Button
                  aria-controls="client-visit-notes-files-panel"
                  aria-selected={visitTab === "notes-files"}
                  id="client-visit-notes-files-tab"
                  onClick={() => setVisitTab("notes-files")}
                  role="tab"
                  type="button"
                  variant="tab"
                >
                  Notes &amp; files
                </Button>
              </div>
            )}
            <div
              aria-labelledby={visit.id ? "client-visit-details-tab" : undefined}
              hidden={Boolean(visit.id && visitTab !== "details")}
              id={visit.id ? "client-visit-details-panel" : undefined}
              role={visit.id ? "tabpanel" : undefined}
            >
              <AdminCard class="min-w-0" padding="compact">
                <form class="space-y-4" onSubmit={(event) => void saveVisit(event)}>
                  {(error || visitFieldsError || administrationFieldsError) && (
                    <Notice role="alert" tone="warning">
                      {error ?? visitFieldsError ?? administrationFieldsError}
                    </Notice>
                  )}
                  <section aria-label="Visit details" class="grid gap-3 md:grid-cols-3">
                    <ConfiguredFieldRenderer
                      field={occurredAtField}
                      value={toLocalDateTimeInput(visit.occurredAt)}
                      onChange={(value) =>
                        updateVisitValue({
                          occurredAt: typeof value === "string" ? toIsoDateTime(value) : "",
                        })
                      }
                    />
                    <ConfiguredFieldRenderer
                      field={statusField}
                      value={visit.status}
                      onChange={(value) => {
                        const status = visitStatusSchema.safeParse(value);
                        if (status.success) {
                          updateVisitValue({ status: status.data });
                        }
                      }}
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
                            setSelectedVolunteer({
                              id: volunteer.id,
                              label: formatName(volunteer),
                            });
                            updateVisitValue({ performedByVolunteerId: volunteer.id });
                          }}
                          selected={selectedVolunteer}
                        />
                      ) : (
                        <div class="space-y-1">
                          <span class="block text-sm font-semibold text-slate-700">
                            {performerField.label}
                          </span>
                          <p class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                            {selectedVolunteer?.label ?? "Not assigned"}
                          </p>
                        </div>
                      ))}
                    <div class="md:col-start-1 md:row-span-2 md:row-start-2 [&_select]:!min-h-32">
                      {renderSnapshotField("documentation")}
                    </div>
                    {renderSnapshotField("intakeDate")}
                    {renderSnapshotField("referralSource")}
                    {renderSnapshotField("foodStampStatus")}
                    {renderSnapshotField("presentingNeed")}
                  </section>
                  <section aria-label="Client visit information" class="space-y-3">
                    <div class="grid gap-3 md:grid-cols-2">
                      {renderSnapshotField("facilityId")}
                      <ConfiguredFieldRenderer
                        field={visitLegacyIdField}
                        value={visit.legacyId}
                        onChange={(value) => updateVisitValue({ legacyId: String(value ?? "") })}
                      />
                    </div>
                    <div class="grid gap-3 border-t border-slate-200 pt-3 md:grid-cols-2">
                      {incomeField && (
                        <IncomeExpenseEditor
                          entries={snapshot?.income ?? []}
                          field={incomeField}
                          onChange={(income) => updateSnapshot({ income })}
                        />
                      )}
                      {expenseField && (
                        <IncomeExpenseEditor
                          entries={snapshot?.expense ?? []}
                          field={expenseField}
                          onChange={(expense) => updateSnapshot({ expense })}
                        />
                      )}
                    </div>
                    <div class="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-200 pt-2 text-sm sm:grid-cols-4">
                      <SummaryValue
                        label="Monthly income total"
                        value={currencyFormatter.format(monthlyIncomeTotal)}
                      />
                      <SummaryValue
                        label="Monthly expense total"
                        value={currencyFormatter.format(monthlyExpenseTotal)}
                      />
                      <SummaryValue label="Household size" value={String(householdSize)} />
                      <SummaryValue label="Income bracket" value={incomeBracketLabel} />
                    </div>
                    {incomeBandPreviewError && (
                      <p class="text-sm text-rose-700" role="alert">
                        {incomeBandPreviewError}
                      </p>
                    )}
                  </section>
                  <div class="grid gap-4 border-t border-slate-200 pt-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,7fr)]">
                    <section aria-label="Household members" class="min-w-0 space-y-3">
                      <h3 class="font-semibold text-slate-900">Household members</h3>
                      <div class="rounded-md border border-slate-200 p-2">
                        {snapshot?.householdMembers.length ? (
                          <div class="space-y-1">
                            {snapshot.householdMembers.map((member, index) => (
                              <label
                                class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"
                                key={member.memberId ?? index}
                              >
                                <span class="truncate text-sm text-slate-800">{member.name}</span>
                                <input
                                  aria-label={`Active household member ${member.name}`}
                                  checked={member.active}
                                  class="h-4 w-4 accent-brand-primary"
                                  type="checkbox"
                                  onChange={(event) =>
                                    updateSnapshot({
                                      householdMembers: snapshot.householdMembers.map(
                                        (current, i) =>
                                          i === index
                                            ? { ...current, active: event.currentTarget.checked }
                                            : current,
                                      ),
                                    })
                                  }
                                />
                              </label>
                            ))}
                          </div>
                        ) : (
                          <p class="text-sm text-slate-600">No household members recorded.</p>
                        )}
                      </div>
                    </section>
                    <section aria-label="Services and notes" class="min-w-0 space-y-3">
                      <h3 class="font-semibold text-slate-900">Services received</h3>
                      {eligibilityLoading && (
                        <output class="text-sm text-slate-600">Checking eligibility…</output>
                      )}
                      {eligibilityError && (
                        <Notice role="alert" tone="warning">
                          Unable to check eligibility: {eligibilityError}
                        </Notice>
                      )}
                      {eligibilityWarnings.map((warning) => (
                        <Notice key={warning.categoryId} tone="warning">
                          {warning.serviceNames.join(", ")} has reached the {warning.times} per{" "}
                          {warning.per} {warning.periodUnit} limit.
                        </Notice>
                      ))}
                      <div class="space-y-2">
                        {visit.administrations.map((administration) => (
                          <div
                            class="grid gap-2 rounded-md border border-slate-200 p-2 sm:grid-cols-[minmax(0,1fr)_7rem_auto] sm:items-start"
                            key={administration.serviceId}
                          >
                            <span class="block font-medium sm:col-span-3">
                              {serviceById.get(administration.serviceId)?.name ??
                                administration.serviceName}
                            </span>
                            <label class="block min-w-0 space-y-1.5">
                              <span class="text-sm font-semibold text-slate-700">Comments</span>
                              <textarea
                                aria-label={`Comments for ${administration.serviceName}`}
                                class="!h-24 !min-h-24 !max-h-none w-full resize-y rounded-md border border-slate-300 px-1.5 py-2 text-sm"
                                maxLength={2000}
                                onInput={(event) =>
                                  updateVisitValue({
                                    administrations: visit.administrations.map((item) =>
                                      item.serviceId === administration.serviceId
                                        ? { ...item, comments: event.currentTarget.value }
                                        : item,
                                    ),
                                  })
                                }
                                rows={8}
                                value={administration.comments ?? ""}
                              />
                            </label>
                            <ConfiguredFieldRenderer
                              field={administrationFieldsByKey.get("quantity")}
                              value={administration.quantity}
                              onChange={(quantity) =>
                                updateVisitValue({
                                  administrations: visit.administrations.map((item) =>
                                    item.serviceId === administration.serviceId
                                      ? {
                                          ...item,
                                          quantity: typeof quantity === "number" ? quantity : 1,
                                        }
                                      : item,
                                  ),
                                })
                              }
                            />
                            <div class="sm:pt-5">
                              <Button
                                aria-label={`Remove ${administration.serviceName}`}
                                onClick={() =>
                                  updateVisitValue({
                                    administrations: visit.administrations.filter(
                                      (item) => item.serviceId !== administration.serviceId,
                                    ),
                                  })
                                }
                                size="icon"
                                type="button"
                                variant="danger-outline"
                              >
                                <Trash2 aria-hidden="true" size={16} />
                              </Button>
                            </div>
                            <div class="grid w-full gap-2 sm:col-span-3 sm:grid-cols-2">
                              <ConfiguredCustomFields
                                fields={administrationFields}
                                values={administration.customFields}
                                onChange={(customFields) =>
                                  updateVisitValue({
                                    administrations: visit.administrations.map((item) =>
                                      item.serviceId === administration.serviceId
                                        ? { ...item, customFields }
                                        : item,
                                    ),
                                  })
                                }
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                      <div class="flex flex-wrap items-end gap-2">
                        <div class="min-w-48 flex-1">
                          {serviceField?.isVisible && (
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
                                  ? { id: pendingService.id, label: pendingService.name }
                                  : null
                              }
                              selectedItems={visit.administrations.map((item) => ({
                                id: item.serviceId,
                                label: item.serviceName,
                              }))}
                            />
                          )}
                        </div>
                        <div class="w-24">
                          <ConfiguredFieldRenderer
                            field={quantityField}
                            value={pendingQuantity}
                            onChange={(value) =>
                              setPendingQuantity(typeof value === "number" ? value : 1)
                            }
                          />
                        </div>
                        <Button
                          aria-label="Add service"
                          disabled={!pendingServiceId}
                          onClick={addService}
                          size="icon"
                          type="button"
                          variant="primary-outline"
                        >
                          <Plus aria-hidden="true" size={18} />
                        </Button>
                      </div>
                      <ConfiguredCustomFields
                        fields={visitFields}
                        values={visit.customFields}
                        onChange={(customFields) => updateVisitValue({ customFields })}
                      />
                    </section>
                  </div>
                  {error && (
                    <Notice role="alert" tone="warning">
                      {error}
                    </Notice>
                  )}
                  <Button disabled={saving || !canWriteContent} type="submit" variant="primary">
                    {saving ? "Saving…" : visit.id ? "Save visit" : "Create visit"}
                  </Button>
                </form>
              </AdminCard>
            </div>
            {visit.id && (
              <div
                aria-labelledby="client-visit-notes-files-tab"
                hidden={visitTab !== "notes-files"}
                id="client-visit-notes-files-panel"
                role="tabpanel"
              >
                {visitTab === "notes-files" && (
                  <EntityNotesAndFilesPanel entityId={visit.id} entityType="visit" />
                )}
              </div>
            )}
          </>
        ) : null}
      </section>
    </div>
  );
}

function snapshotFromPerson(person: Person): ClientVisitSnapshot {
  return {
    facilityId: person.facilityId,
    incomeBand: person.incomeBand,
    income: person.income.map(({ label, amount }) => ({ label, amount })),
    expense: person.expense.map(({ label, amount }) => ({ label, amount })),
    referralSource: person.referralSource,
    presentingNeed: person.presentingNeed,
    intakeDate: person.intakeDate,
    foodStampStatus: person.foodStampStatus,
    documentation: [...person.documentation],
    householdMembers: person.householdMembers
      .filter(({ active }) => active)
      .map((member) => ({
        memberId: member.id,
        name: member.name,
        dateOfBirth: member.dateOfBirth,
        gender: member.gender,
        nationalityRace: member.nationalityRace,
        relation: member.relation,
        active: true,
      })),
  };
}

function SummaryValue({ label, value }: { label: string; value: string }) {
  return (
    <div class="min-w-0">
      <p class="text-xs text-slate-600">{label}</p>
      <p class="font-semibold text-slate-900">{value}</p>
    </div>
  );
}
