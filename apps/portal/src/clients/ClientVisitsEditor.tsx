import { useEffect, useRef, useState } from "preact/hooks";
import { route } from "preact-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { getQueryError } from "@thecaringplace/open-pantry-query";
import { Plus, Trash2 } from "lucide-preact";
import {
  calculateMonthlyTotal,
  visitStatusSchema,
  type ClientVisitSnapshot,
  type Person,
  type ServiceDefinition,
  type Visit,
  type VisitInput,
} from "@thecaringplace/open-pantry-contracts";
import {
  ConfiguredCustomFields,
  ConfiguredFieldRenderer,
  ErrorContent,
  Button,
  Notice,
  toIsoDateTime,
  toLocalDateTimeInput,
  ErrorNotice,
} from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { type EntitySelection } from "../components/EntityPicker.js";
import { FacilityPickerField } from "../components/FacilityPickerField.js";
import { ServiceAdministrationPicker } from "../components/ServiceAdministrationPicker.js";
import { VolunteerPerformerField } from "../components/VolunteerPerformerField.js";
import { volunteerSelection } from "../components/VolunteerPicker.js";
import type { FormField } from "../fields/api.js";
import { useFormFields } from "../fields/useFormFields.js";
import { useToast } from "../components/ToastProvider.js";
import { orderAdministrationIndex, VisitOrderDetails } from "../visits/VisitOrderDetails.js";
import { getFacility } from "../facilities/api.js";
import { getPerson } from "../people/api.js";
import { personTabPath } from "../people/personPaths.js";
import { listServiceDefinitions } from "../services/api.js";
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
import { usePortalAuth } from "../auth/PortalAuthContext.js";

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

function newVisitFor(client: Person): Visit {
  return {
    ...emptyVisit,
    clientId: client.id,
    occurredAt: new Date().toISOString(),
    clientSnapshot: snapshotFromPerson(client),
  };
}

export function ClientVisitsEditor({
  client,
  visitId,
  personFields,
  onPersonUpdated,
  orderDraft,
}: {
  client: Person;
  visitId: string | undefined;
  personFields: FormField[];
  onPersonUpdated: () => Promise<void>;
  orderDraft?: {
    id: string;
    source: Visit | null;
    onSaved: (visit: Visit) => void;
    onBack: () => void;
  };
}) {
  const { hasPermission } = usePortalAuth();
  const canWriteContent = hasPermission("writeContent");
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
  const [visit, setVisit] = useState<Visit | null>(() =>
    orderDraft ? orderVisitDraft(client, orderDraft.source) : null,
  );
  const selectedVisitId = visitId === "new" ? null : (visitId ?? null);
  const [visitTab, setVisitTab] = useState<"details" | "notes-files">("details");
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadingVisit, setLoadingVisit] = useState(false);
  const [copyingVisit, setCopyingVisit] = useState(false);
  const [isCopyDraft, setIsCopyDraft] = useState(false);
  const showToast = useToast();
  const copyHeading = useRef<HTMLHeadingElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const [services, setServices] = useState<ServiceDefinition[]>([]);
  const [pendingServiceId, setPendingServiceId] = useState("");
  const [pendingQuantity, setPendingQuantity] = useState(1);
  const [facilitySelection, setFacilitySelection] = useState<EntitySelection | null>(null);
  const [selectedVolunteer, setSelectedVolunteer] = useState<EntitySelection | null>(null);
  const queryClient = useQueryClient();
  const servicesQuery = useQuery({
    queryKey: ["service-definitions"],
    queryFn: listServiceDefinitions,
  });
  const selectedVisitQuery = useQuery({
    queryKey: ["visits", selectedVisitId],
    queryFn: () => getVisit(selectedVisitId ?? ""),
    enabled: Boolean(selectedVisitId),
  });
  const performerId = selectedVisitQuery.data?.performedByVolunteerId;
  const performerQuery = useQuery({
    queryKey: ["people", "volunteers", performerId],
    queryFn: () => getPerson(performerId ?? ""),
    enabled: Boolean(performerId),
  });
  const facilityId = visit?.clientSnapshot?.facilityId ?? null;
  const facilityQuery = useQuery({
    queryKey: ["facilities", facilityId],
    queryFn: () => getFacility(facilityId ?? ""),
    enabled: Boolean(facilityId),
  });
  const serviceIdsKey =
    visit?.administrations.map(({ serviceId }) => serviceId).join("\u001f") ?? "";
  const eligibilityServiceIds = serviceIdsKey ? [...new Set(serviceIdsKey.split("\u001f"))] : [];
  const eligibilityEnabled = Boolean(
    !visit?.id && visit?.id !== undefined && eligibilityServiceIds.length,
  );
  const eligibilityQuery = useQuery({
    queryKey: ["visit-eligibility", client.id, visit?.occurredAt, eligibilityServiceIds],
    queryFn: () =>
      getVisitEligibility({
        clientId: client.id,
        occurredAt: visit?.occurredAt ?? "",
        serviceIds: eligibilityServiceIds,
      }),
    enabled: eligibilityEnabled,
  });
  const saveVisitMutation = useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: VisitInput }) =>
      id ? updateVisit(id, input) : createVisit(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["visits"] });
    },
  });
  const eligibilityWarnings = eligibilityQuery.data?.ineligibleCategories ?? [];
  const eligibilityError = getQueryError(
    eligibilityQuery.error,
    eligibilityQuery.isError,
    "Unable to check service eligibility.",
  );
  const eligibilityLoading = eligibilityQuery.isLoading;

  function navigateToVisit(nextVisitId: string) {
    if (visitId !== nextVisitId) {
      route(`${personTabPath(client.id, "visits")}/${encodeURIComponent(nextVisitId)}`);
    }
  }

  function startNewVisit() {
    setIsCopyDraft(false);
    setVisitTab("details");
    setVisit(newVisitFor(client));
    setError(null);
    navigateToVisit("new");
  }

  useEffect(() => {
    if (orderDraft) {
      return;
    }
    setVisitTab("details");
    setError(null);
    if (visitId !== "new") {
      setIsCopyDraft(false);
    }
    setVisit((current) => {
      if (visitId === "new") {
        // A newly started or copied draft may already be loaded.
        return current?.id === "" && current.clientId === client.id ? current : newVisitFor(client);
      }
      return current?.id === visitId ? current : null;
    });
  }, [client, visitId, orderDraft]);

  useEffect(() => {
    if (isCopyDraft && !copyingVisit && copyHeading.current) {
      copyHeading.current.focus({ preventScroll: true });
      copyHeading.current.scrollIntoView({ block: "center" });
    }
  }, [isCopyDraft, copyingVisit]);

  useEffect(() => {
    if (servicesQuery.data) {
      setServices(servicesQuery.data);
    }
    if (servicesQuery.error) {
      setError(
        servicesQuery.error instanceof Error ? servicesQuery.error : "Unable to load services.",
      );
    }
  }, [servicesQuery.data, servicesQuery.error]);

  useEffect(() => {
    if (!selectedVisitId) {
      setLoadingVisit(false);
      return;
    }
    setLoadingVisit(selectedVisitQuery.isLoading);
    if (selectedVisitQuery.error) {
      setError(
        selectedVisitQuery.error instanceof Error
          ? selectedVisitQuery.error
          : "Unable to load this visit.",
      );
    }
    const loaded = selectedVisitQuery.data;
    if (loaded) {
      if (loaded.clientId !== client.id) {
        setError("This visit does not belong to this client.");
      } else {
        setError(null);
        setVisit({
          ...loaded,
          clientSnapshot: loaded.clientSnapshot ?? snapshotFromPerson(client),
        });
      }
    }
  }, [
    client,
    selectedVisitId,
    selectedVisitQuery.data,
    selectedVisitQuery.error,
    selectedVisitQuery.isLoading,
  ]);

  useEffect(() => {
    const volunteerId = visit?.performedByVolunteerId;
    if (!volunteerId) {
      setSelectedVolunteer(null);
      return;
    }
    setSelectedVolunteer({ id: volunteerId, label: "Resolving volunteer…" });
    if (performerQuery.data) {
      setSelectedVolunteer(volunteerSelection(performerQuery.data));
    }
  }, [performerQuery.data, visit?.performedByVolunteerId]);

  useEffect(() => {
    if (!facilityId) {
      setFacilitySelection(null);
      return;
    }
    setFacilitySelection((current) =>
      current?.id === facilityId ? current : { id: facilityId, label: "Resolving facility…" },
    );
    if (facilityQuery.data) {
      setFacilitySelection({
        id: facilityQuery.data.id,
        label: facilityQuery.data.name || facilityQuery.data.id,
      });
    }
  }, [facilityId, facilityQuery.data]);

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
  const [previewInput, setPreviewInput] = useState<{
    monthlyIncomeTotal: number;
    householdSize: number;
  } | null>(null);
  const previewDebounceReady =
    previewInput?.monthlyIncomeTotal === monthlyIncomeTotal &&
    previewInput.householdSize === householdSize;
  const incomeBandQuery = useQuery({
    queryKey: ["visit-income-band-preview", monthlyIncomeTotal, householdSize],
    queryFn: () => {
      if (!previewInput) {
        throw new Error("Income preview is not ready.");
      }
      return previewVisitIncomeBand(previewInput);
    },
    enabled: hasSnapshot && previewDebounceReady,
  });
  const incomeBandPreview = incomeBandQuery.data ?? null;
  const incomeBandPreviewLoading =
    hasSnapshot && (!previewDebounceReady || incomeBandQuery.isLoading);
  const incomeBandPreviewError =
    incomeBandQuery.error instanceof Error ? incomeBandQuery.error : null;
  const currencyFormatter = incomeBandPreview
    ? new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: incomeBandPreview.currency,
      })
    : new Intl.NumberFormat(undefined, { style: "decimal", maximumFractionDigits: 2 });
  let incomeBracketLabel = "—";
  if (incomeBandPreviewLoading) {
    incomeBracketLabel = "Calculating…";
  } else if (incomeBandPreviewError) {
    incomeBracketLabel = "Unavailable";
  } else if (incomeBandPreview) {
    incomeBracketLabel = incomeBandPreview.incomeBand?.label ?? "No matching bracket";
  }

  useEffect(() => {
    if (!hasSnapshot) {
      setPreviewInput(null);
      return undefined;
    }
    const timeout = window.setTimeout(() => {
      setPreviewInput({ monthlyIncomeTotal, householdSize });
    }, 250);
    return () => window.clearTimeout(timeout);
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
  const visitEditorLoading = loadingVisit || visitFieldsLoading || administrationFieldsLoading;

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

  async function copyVisit(sourceVisitId: string) {
    setCopyingVisit(true);
    setError(null);
    try {
      const source = await queryClient.fetchQuery({
        queryKey: ["visits", sourceVisitId],
        queryFn: () => getVisit(sourceVisitId),
      });
      if (source.clientId !== client.id) {
        throw new Error("This visit does not belong to this client.");
      }
      const sourceSnapshot = source.clientSnapshot ?? snapshotFromPerson(client);
      const now = new Date().toISOString();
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
      setIsCopyDraft(true);
      navigateToVisit("new");
      showToast("Visit copy is ready to review.");
    } catch (cause) {
      setError(cause instanceof Error ? cause : "Unable to copy this visit.");
    } finally {
      setCopyingVisit(false);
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
        status: orderDraft ? ("in_progress" as const) : visit.status,
        legacyId: visit.legacyId,
        clientId: client.id,
        administrations: visit.administrations.map((administration) => ({
          ...administration,
          comments: administration.comments ?? "",
        })),
        clientSnapshot: { ...snapshot, incomeBand: snapshot.incomeBand ?? null },
        customFields: visit.customFields,
      };
      if (orderDraft) {
        const saved = await createVisit(input, { id: orderDraft.id });
        void queryClient.invalidateQueries({ queryKey: ["visits"] });
        await onPersonUpdated();
        orderDraft.onSaved(saved);
        return;
      }
      const saved = await saveVisitMutation.mutateAsync({
        ...(visit.id ? { id: visit.id } : {}),
        input,
      });
      setVisit(saved);
      setIsCopyDraft(false);
      navigateToVisit(saved.id);
      setRefreshKey((current) => current + 1);
      showToast(visit.id ? "Visit saved." : "Visit created.");
      await onPersonUpdated();
    } catch (cause) {
      setError(cause instanceof Error ? cause : "Unable to save this visit.");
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
        <FacilityPickerField
          label={field.label}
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

  const completedOrder = visit?.id ? selectedVisitQuery.data?.order : undefined;
  const orderIndex =
    visit && completedOrder
      ? orderAdministrationIndex({ order: completedOrder, administrations: visit.administrations })
      : -1;

  return (
    <div class={orderDraft ? "" : "grid gap-4 lg:grid-cols-[minmax(12rem,0.8fr)_minmax(0,2fr)]"}>
      {!orderDraft && (
        <aside class="min-w-0">
          <VisitsPage
            key={refreshKey}
            clientId={client.id}
            copyingVisit={copyingVisit}
            onCreateVisit={startNewVisit}
            onCopyVisit={(id) => void copyVisit(id)}
            onSelectVisit={navigateToVisit}
            savingVisit={saving}
            selectedVisitId={selectedVisitId}
          />
        </aside>
      )}
      <section aria-label="Visit editor" class="min-w-0 space-y-4">
        <output aria-live="polite" class={copyingVisit ? "block text-slate-600" : "sr-only"}>
          {copyingVisit && "Preparing visit copy…"}
        </output>
        {isCopyDraft && !copyingVisit && (
          <div class="rounded-lg border border-slate-200 bg-slate-50 p-4 text-slate-700">
            <h2
              aria-describedby="visit-copy-instructions"
              class="font-semibold text-slate-900"
              ref={copyHeading}
              tabIndex={-1}
            >
              Unsaved visit copy
            </h2>
            <p class="mt-1 text-sm" id="visit-copy-instructions">
              Review the copied details, then select Create visit to save a separate visit.
            </p>
          </div>
        )}
        {!visit && !loadingVisit && !copyingVisit && error && <ErrorNotice error={error} />}
        {!visit && !loadingVisit && !copyingVisit && !error && (
          <div class="rounded-lg border border-slate-200 p-4 text-sm text-slate-600">
            Select a visit date or add a visit.
          </div>
        )}
        {!copyingVisit && visitEditorLoading && <p class="text-slate-600">Loading visit…</p>}
        {visit && !copyingVisit && !visitEditorLoading && (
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
                    <ErrorNotice error={error ?? visitFieldsError ?? administrationFieldsError} />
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
                    {!orderDraft && (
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
                    )}
                    {performerField?.isVisible && (
                      <VolunteerPerformerField
                        label={performerField.label}
                        onSelect={(volunteer) => {
                          setSelectedVolunteer(volunteerSelection(volunteer));
                          updateVisitValue({ performedByVolunteerId: volunteer.id });
                        }}
                        selected={selectedVolunteer}
                        unassignedLabel="Not assigned"
                      />
                    )}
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
                      <div class="text-sm text-rose-700" role="alert">
                        <ErrorContent error={incomeBandPreviewError} />
                      </div>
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
                          <div class="min-w-0 space-y-1">
                            <p>Unable to check eligibility.</p>
                            <ErrorContent error={eligibilityError} />
                          </div>
                        </Notice>
                      )}
                      {eligibilityWarnings.map((warning) => (
                        <Notice key={warning.categoryId} tone="warning">
                          {warning.serviceNames.join(", ")} has reached the {warning.times} per{" "}
                          {warning.per} {warning.periodUnit} limit.
                        </Notice>
                      ))}
                      <div class="space-y-2">
                        {visit.administrations.map((administration, index) => (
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
                            {completedOrder && index === orderIndex && (
                              <div class="min-w-0 sm:col-span-3">
                                <VisitOrderDetails order={completedOrder} />
                              </div>
                            )}
                          </div>
                        ))}
                        {completedOrder && orderIndex === -1 && (
                          <VisitOrderDetails order={completedOrder} />
                        )}
                      </div>
                      <div class="flex flex-wrap items-end gap-2">
                        <div class="min-w-48 flex-1">
                          {serviceField?.isVisible && (
                            <ServiceAdministrationPicker
                              administrations={visit.administrations}
                              label={serviceField.label}
                              onSelect={(service) => setPendingServiceId(service.id)}
                              pendingService={pendingService}
                              servicesById={serviceById}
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
                  {error && <ErrorNotice error={error} />}
                  <div
                    class={
                      orderDraft ? "flex flex-wrap items-center justify-between gap-3" : undefined
                    }
                  >
                    {orderDraft && (
                      <Button type="button" variant="secondary" onClick={orderDraft.onBack}>
                        Back to find client
                      </Button>
                    )}
                    <Button disabled={saving || !canWriteContent} type="submit" variant="primary">
                      {(() => {
                        if (saving) {
                          return "Saving…";
                        }
                        if (visit.id) {
                          return "Save visit";
                        }
                        return orderDraft ? "Create visit and continue" : "Create visit";
                      })()}
                    </Button>
                  </div>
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
        )}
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
        raceEthnicity: member.raceEthnicity,
        relation: member.relation,
        active: true,
      })),
  };
}

export function orderVisitDraft(client: Person, source: Visit | null): Visit {
  return {
    ...newVisitFor(client),
    status: "in_progress",
    clientSnapshot: source?.clientSnapshot ?? snapshotFromPerson(client),
    customFields: { ...source?.customFields },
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
