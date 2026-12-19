import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { route } from "preact-router";
import { useToast } from "../components/ToastProvider.js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import {
  formatName,
  type Person,
  type PersonCreate,
  type PersonRole,
} from "@thecaringplace/open-pantry-contracts";
import type { Facility } from "@thecaringplace/open-pantry-contracts";
import { AdminCard } from "../components/AdminCard.js";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { DangerZone } from "../components/DangerZone.js";
import { type EntitySelection } from "../components/EntityPicker.js";
import { FacilityPickerField } from "../components/FacilityPickerField.js";
import { PageHeading } from "../components/PageHeading.js";
import type { FormField } from "../fields/api.js";
import { useFormFields } from "../fields/useFormFields.js";
import { createPerson, deletePerson, getPerson, updatePerson } from "./api.js";
import DonationsPage from "../donations/DonationsPage.js";
import { VolunteerTimeEntries } from "../volunteers/VolunteerTimeEntries.js";
import { ClientServiceEligibility } from "../clients/ClientServiceEligibility.js";
import { ClientVisitHistory } from "../clients/ClientVisitHistory.js";
import { ClientVisitsEditor } from "../clients/ClientVisitsEditor.js";
import { ClientBadgePanel } from "../clients/ClientBadgePanel.js";
import { HouseholdMembersEditor, IncomeExpenseEditor } from "../clients/PersonFieldEditors.js";
import {
  ConfiguredCustomFields,
  ConfiguredFieldRenderer,
  ErrorContent,
  Button,
  MenuItemLink,
  PrimaryActionLink,
} from "@thecaringplace/open-pantry-ui";
import { PersonRoleControl } from "./PersonRoleControl.js";
import { PersonQuickActions } from "./PersonQuickActions.js";
import {
  clearPersonFormDraft,
  getPersonFormDraft,
  savePersonFormDraft,
} from "./personFormDrafts.js";
import { EntityNotesAndFilesPanel } from "../components/EntityNotesAndFilesPanel.js";
import { VolunteerBadgePanel } from "../volunteers/VolunteerBadgePanel.js";
import { personTabPath, type PersonTab } from "./personPaths.js";
import { usePortalAuth } from "../auth/PortalAuthContext.js";

const personFieldGroups = [
  {
    title: "Personal details",
    keys: ["birthday", "gender", "maritalStatus", "raceEthnicity"],
  },
  {
    title: "Contact information",
    keys: ["email", "phone", "alternatePhone"],
  },
  {
    title: "Address",
    keys: ["address1", "address2", "city", "region", "postalCode"],
  },
  {
    title: "Identification",
    keys: ["idType", "idJurisdiction", "idNumber"],
  },
  {
    title: "Intake details",
    keys: [
      "facilityId",
      "intakeDate",
      "referralSource",
      "presentingNeed",
      "foodStampStatus",
      "documentation",
    ],
  },
  {
    title: "Volunteer details",
    keys: ["status"],
  },
] as const;

const householdFinanceKeys = new Set(["income", "expense"]);
const hiddenPersonFieldKeys = new Set([
  "incomeTotal",
  "expenseTotal",
  "incomeBand",
  "legacyId",
  "userId",
]);
const compactFieldGridClass =
  "grid gap-x-3 gap-y-2 md:grid-cols-3 lg:grid-cols-4 [&_label]:space-y-1 [&_label>span]:text-xs [&_input]:!min-h-9 [&_input]:!px-2 [&_input]:!py-1 [&_select]:!min-h-9 [&_select]:!px-2 [&_select]:!py-1";
const clientRoleTabs = [
  { id: "visits", label: "Visits" },
  { id: "visit-history", label: "Visit history" },
] as const;
const notesFilesTab = { id: "notes-files", label: "Notes & files" } as const;
const emptyPerson: PersonCreate = {
  roles: [],
  firstName: "",
  middleName: "",
  lastName: "",
  birthday: null,
  gender: null,
  raceEthnicity: null,
  maritalStatus: null,
  facilityId: null,
  legacyId: null,
  idType: null,
  idJurisdiction: null,
  idNumber: null,
  income: [],
  expense: [],
  foodStampStatus: null,
  documentation: [],
  incomeTotal: 0,
  expenseTotal: 0,
  incomeBand: null,
  referralSource: null,
  presentingNeed: null,
  intakeDate: null,
  email: null,
  phone: null,
  alternatePhone: null,
  householdMembers: [],
  customFields: {},
};

export default function PersonFormPage({
  personId,
  initialRole,
  tab = "profile",
  visitId,
  onPersonUpdated,
  createClientForOrder,
}: {
  personId?: string;
  initialRole?: PersonRole;
  tab?: PersonTab;
  visitId?: string;
  onPersonUpdated?: (person: Person) => void;
  createClientForOrder?: { onCreated: (person: Person) => void; cancelHref: string };
}) {
  const { hasPermission } = usePortalAuth();
  const canManageUsers = hasPermission("manageUsers");
  const canManageOperations = hasPermission("manageOperations");
  const canManageFundraising = hasPermission("manageFundraising");
  const canReadContent = hasPermission("readContent") || hasPermission("writeContent");
  const canWriteContent = hasPermission("writeContent");
  const clientId = personId;
  const showToast = useToast();
  const { fields, loading: fieldsLoading, error: fieldsError } = useFormFields("person");
  const { fields: householdMemberFields } = useFormFields("household_member");
  const queryClient = useQueryClient();
  const startingRole = createClientForOrder ? "client" : initialRole;
  const personQuery = useQuery({
    queryKey: ["people", clientId],
    queryFn: () => getPerson(clientId ?? ""),
    enabled: Boolean(clientId),
  });
  const [values, setValuesState] = useState<PersonCreate>(() => ({
    ...emptyPerson,
    roles: startingRole ? [startingRole] : [],
    ...(initialRole === "volunteer" ? { status: "active" } : {}),
  }));
  const [loadedClient, setLoadedClient] = useState<Person | null>(null);
  const [selectedFacility, setSelectedFacility] = useState<EntitySelection | null>(null);
  const loading = Boolean(clientId && personQuery.isLoading);
  const [saving, setSaving] = useState(false);
  const [visibleBadgePreview, setVisibleBadgePreview] = useState<"client" | "volunteer" | null>(
    null,
  );
  const [error, setError] = useState<string | Error | null>(null);
  const initializedForRef = useRef<string | null>(null);
  const saveMutation = useMutation({
    mutationFn: async ({ id, person }: { id?: string; person: PersonCreate }) =>
      id
        ? updatePerson(
            id,
            profilePersonValues({ ...person, roles: loadedClient?.roles ?? person.roles }),
          )
        : createPerson(profilePersonValues(person)),
    onSuccess: async (saved) => {
      queryClient.setQueryData(["people", saved.id], saved);
      await queryClient.invalidateQueries({ queryKey: ["people"] });
    },
  });
  const deleteMutation = useMutation({
    mutationFn: deletePerson,
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: ["people"] }),
  });
  const visibleBuiltinFields = fields.filter(
    (field) => field.isVisible && !field.isCustom && !hiddenPersonFieldKeys.has(field.key),
  );
  const nameKeys = new Set(["firstName", "middleName", "lastName"]);
  const nameFields = visibleBuiltinFields.filter((field) => nameKeys.has(field.key));
  const groupedKeys = new Set([...nameKeys, ...personFieldGroups.flatMap(({ keys }) => keys)]);
  const groupedFields = personFieldGroups.map(({ title, keys }) => ({
    title,
    fields: keys.flatMap((key) => {
      if (key === "status" && !values.roles.includes("volunteer")) {
        return [];
      }
      const field = visibleBuiltinFields.find((candidate) => candidate.key === key);
      return field ? [field] : [];
    }),
  }));
  const otherFields = visibleBuiltinFields.filter(
    (field) => !groupedKeys.has(field.key) && !householdFinanceKeys.has(field.key),
  );
  const profileGroups = groupedFields.filter(({ title }) => title !== "Intake details");
  const visibleCustomFields = fields.some((field) => field.isCustom && field.isVisible);
  const canViewTimeEntries = Boolean(
    clientId &&
    loadedClient?.roles.includes("volunteer") &&
    canManageUsers &&
    canReadContent &&
    canWriteContent,
  );
  const canViewDonations = Boolean(
    clientId && loadedClient?.roles.includes("donor") && canManageFundraising,
  );
  const creatableRoles: PersonRole[] = [
    ...(canWriteContent || canManageOperations ? (["client"] as const) : []),
    ...(canManageOperations ? (["volunteer"] as const) : []),
    ...(canManageFundraising ? (["donor"] as const) : []),
  ];
  const roleLabels: Record<PersonRole, string> = {
    client: "Client",
    volunteer: "Volunteer",
    donor: "Donor",
  };
  const availablePersonTabs: Array<{ id: PersonTab; label: string }> = [
    { id: "profile", label: "Basic demographics" },
    ...(loadedClient?.roles.includes("client") ? clientRoleTabs : []),
    ...(canViewTimeEntries ? [{ id: "time-entries" as const, label: "Time entries" }] : []),
    ...(canManageOperations &&
    (loadedClient?.roles.includes("client") || loadedClient?.roles.includes("volunteer"))
      ? [{ id: "badges" as const, label: "Badges" }]
      : []),
    ...(canViewDonations ? [{ id: "donations" as const, label: "Donations" }] : []),
    ...(clientId && loadedClient ? [notesFilesTab] : []),
  ];
  const visibleActiveTab = availablePersonTabs.some(({ id }) => id === tab) ? tab : "profile";

  const updateValues = useCallback(
    (next: PersonCreate | ((current: PersonCreate) => PersonCreate)) => {
      setValuesState((current) => {
        const updated = typeof next === "function" ? next(current) : next;
        if (clientId) {
          savePersonFormDraft(clientId, updated);
        }
        return updated;
      });
    },
    [clientId],
  );

  function handlePersonUpdated(updated: Person) {
    setLoadedClient(updated);
    queryClient.setQueryData(["people", updated.id], updated);
    updateValues((current) => ({ ...current, roles: updated.roles }));
    onPersonUpdated?.(updated);
  }

  function renderGroups(groups: typeof groupedFields) {
    return groups.map(
      ({ title, fields: groupFields }) =>
        groupFields.length > 0 && (
          <div class="space-y-1.5" key={title}>
            <div class={compactFieldGridClass}>
              {groupFields.map((field) => (
                <div key={field.key}>{renderField(field)}</div>
              ))}
            </div>
          </div>
        ),
    );
  }

  function renderProfileFields() {
    return (
      <div class="space-y-3">
        {nameFields.length > 0 && (
          <div class="space-y-1.5">
            <div class="grid gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1.3fr)_5rem_minmax(0,1.3fr)] [&_label]:space-y-1 [&_label>span]:text-xs [&_input]:!min-h-9 [&_input]:!px-2 [&_input]:!py-1">
              {nameFields.map((field) => (
                <div key={field.key}>{renderField(field)}</div>
              ))}
            </div>
          </div>
        )}
        {renderGroups(profileGroups)}
        {renderCustomFields()}
        <HouseholdMembersEditor
          fields={householdMemberFields}
          members={values.householdMembers ?? []}
          onChange={(householdMembers) =>
            updateValues((current) => ({ ...current, householdMembers }))
          }
        />
      </div>
    );
  }

  function renderCustomFields() {
    return (
      <div class="space-y-4">
        {otherFields.length > 0 && (
          <div class="space-y-2">
            <div class={compactFieldGridClass}>
              {otherFields.map((field) => (
                <div key={field.key}>{renderField(field)}</div>
              ))}
            </div>
          </div>
        )}
        {visibleCustomFields && (
          <section aria-label="Custom fields" class="space-y-2">
            <div class={compactFieldGridClass}>
              <ConfiguredCustomFields
                fields={fields}
                values={values.customFields ?? {}}
                onChange={(customFields) =>
                  updateValues((current) => ({ ...current, customFields }))
                }
              />
            </div>
          </section>
        )}
      </div>
    );
  }

  function renderSaveActions() {
    return (
      <div class="flex flex-wrap gap-3 border-t border-slate-200 pt-5">
        <Button variant="primary" disabled={saving}>
          {(() => {
            if (saving) {
              return "Saving…";
            }
            if (clientId) {
              return "Save person";
            }
            return createClientForOrder ? "Create client and continue" : "Create person";
          })()}
        </Button>
        <a
          class="inline-flex min-h-9 items-center rounded-lg border border-slate-300 px-4 py-1 font-semibold"
          href={createClientForOrder?.cancelHref ?? "/people"}
        >
          Cancel
        </a>
      </div>
    );
  }

  function navigateToTab(nextTab: PersonTab) {
    if (clientId && visibleActiveTab !== nextTab) {
      route(personTabPath(clientId, nextTab));
    }
  }

  useEffect(() => {
    if (clientId && loadedClient?.id === clientId && tab !== visibleActiveTab) {
      route(personTabPath(clientId, visibleActiveTab), true);
    }
  }, [clientId, loadedClient, tab, visibleActiveTab]);

  function renderField(field: FormField) {
    const rawValue = Object.entries(values).find(([key]) => key === field.key)?.[1];
    const fieldValue =
      rawValue === null ||
      typeof rawValue === "string" ||
      typeof rawValue === "number" ||
      typeof rawValue === "boolean"
        ? rawValue
        : undefined;
    const updateValue = (value: string | number | boolean | string[] | null) => {
      if (Array.isArray(value)) {
        return;
      }
      updateValues((current) => ({ ...current, [field.key]: value }));
    };

    if (field.fieldType === "income_expense") {
      const entries = Array.isArray(rawValue) ? rawValue.filter(isIncomeExpenseEntry) : [];
      return (
        <IncomeExpenseEditor
          entries={entries}
          field={field}
          onChange={(next) => updateValues((current) => ({ ...current, [field.key]: next }))}
        />
      );
    }

    if (field.fieldType === "relationship" && field.referenceTarget === "facilities") {
      return (
        <FacilityPickerField
          label={field.label}
          required={field.isRequired}
          onClear={() => {
            setSelectedFacility(null);
            updateValue(null);
          }}
          onSelect={(facility) => {
            setSelectedFacility(facilitySelection(facility));
            updateValue(facility.id);
          }}
          selected={selectedFacility}
        />
      );
    }

    return <ConfiguredFieldRenderer field={field} onChange={updateValue} value={fieldValue} />;
  }

  useEffect(() => {
    const key = clientId ?? "new";
    if (initializedForRef.current === key || loading) {
      return;
    }
    if (personQuery.error) {
      setError(personQuery.error instanceof Error ? personQuery.error : "Unable to load person.");
      initializedForRef.current = key;
      return;
    }
    const client = personQuery.data;
    initializedForRef.current = key;
    setLoadedClient(client ?? null);
    if (client && clientId) {
      updateValues({
        ...personFormValues(client),
        ...getPersonFormDraft(clientId),
        roles: client.roles,
      });
      setSelectedFacility(
        client.facilityId ? { id: client.facilityId, label: "Resolving facility…" } : null,
      );
    }
  }, [clientId, loading, personQuery.data, personQuery.error, updateValues]);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!clientId && values.roles.length === 0) {
      setError("Select at least one participation role.");
      return;
    }
    const missingField = fields.find((field) => {
      if (
        !field.isVisible ||
        !field.isRequired ||
        field.isCustom ||
        field.fieldType === "boolean" ||
        hiddenPersonFieldKeys.has(field.key)
      ) {
        return false;
      }
      if (personFieldTab(field.key) !== "profile") {
        return false;
      }
      if (field.key === "status" && !values.roles.includes("volunteer")) {
        return false;
      }
      return !Object.entries(values).find(([key]) => key === field.key)?.[1];
    });
    if (missingField) {
      setError(`${missingField.label} is required.`);
      if (clientId) {
        navigateToTab(personFieldTab(missingField.key));
      }
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (clientId) {
        const saved = await saveMutation.mutateAsync({ id: clientId, person: values });
        setLoadedClient(saved);
        updateValues(personFormValues(saved));
        clearPersonFormDraft(clientId);
        showToast("Person saved.");
      } else {
        const created = await saveMutation.mutateAsync({ person: values });
        showToast("Person created.");
        if (createClientForOrder) {
          createClientForOrder.onCreated(created);
        } else {
          route(`/people/${encodeURIComponent(created.id)}`);
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause : "Unable to save person.");
    } finally {
      setSaving(false);
    }
  }

  async function reloadClient() {
    if (!clientId) {
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["people", clientId] });
    const client = await queryClient.fetchQuery({
      queryKey: ["people", clientId],
      queryFn: () => getPerson(clientId),
    });
    setLoadedClient(client);
    updateValues(personFormValues(client));
  }

  async function remove() {
    if (!clientId || !window.confirm("Delete this person?")) {
      return;
    }
    try {
      await deleteMutation.mutateAsync(clientId);
      showToast("Person deleted.");
      route("/people");
    } catch (cause) {
      setError(cause instanceof Error ? cause : "Unable to delete person.");
    }
  }

  const canCreateUserAccount = Boolean(
    loadedClient &&
    canManageUsers &&
    canManageOperations &&
    loadedClient.roles.includes("volunteer") &&
    !loadedClient.userId,
  );
  const hasQuickActions = Boolean(
    loadedClient &&
    ((loadedClient.roles.includes("client") && canWriteContent) ||
      (loadedClient.roles.includes("volunteer") && canWriteContent && canManageUsers) ||
      (loadedClient.roles.includes("donor") && canManageFundraising)),
  );
  const personRoleActions =
    loadedClient && (hasQuickActions || canCreateUserAccount) ? (
      <>
        {hasQuickActions && (
          <PersonQuickActions
            personId={loadedClient.id}
            roles={loadedClient.roles}
            canStartOrder={canWriteContent}
            canCreateVisit={canWriteContent}
            canLogTime={canWriteContent && canManageUsers}
            canLogDonation={canManageFundraising}
            presentation="menu"
          />
        )}
        {canCreateUserAccount && (
          <MenuItemLink href={`/users/new?personId=${encodeURIComponent(loadedClient.id)}`}>
            Create user account
          </MenuItemLink>
        )}
      </>
    ) : undefined;

  return (
    <>
      {clientId && (
        <a class="text-sm font-semibold text-brand-primary hover:underline" href="/people">
          ← All People
        </a>
      )}
      {createClientForOrder && <h2 class="text-xl font-semibold">Add client</h2>}
      {!createClientForOrder && (
        <PageHeading
          action={
            clientId &&
            loadedClient &&
            ((canManageUsers &&
              canManageOperations &&
              loadedClient.roles.includes("volunteer") &&
              !loadedClient.userId) ||
              canManageOperations ||
              canWriteContent ||
              canManageFundraising) ? (
              <div class="flex flex-wrap items-center justify-end gap-2">
                {(canManageOperations || canWriteContent || canManageFundraising) && (
                  <PersonRoleControl
                    onPersonUpdated={handlePersonUpdated}
                    person={loadedClient}
                    actions={personRoleActions}
                  />
                )}
                {canManageUsers &&
                  canManageOperations &&
                  loadedClient.roles.includes("volunteer") &&
                  !loadedClient.userId && (
                    <PrimaryActionLink
                      href={`/users/new?personId=${encodeURIComponent(loadedClient.id)}`}
                    >
                      Create user account
                    </PrimaryActionLink>
                  )}
              </div>
            ) : undefined
          }
          title={
            clientId ? `Manage ${loadedClient ? formatName(loadedClient) : "person"}` : "Add person"
          }
        />
      )}
      <div class="space-y-6">
        {clientId && loadedClient && !loading && (
          <div
            aria-label="Person sections"
            class="flex flex-wrap border-b border-slate-200"
            role="tablist"
          >
            {availablePersonTabs.map(({ id, label }) => (
              <Button
                aria-controls={`client-${id}-panel`}
                aria-selected={visibleActiveTab === id}
                id={`client-${id}-tab`}
                key={id}
                onClick={() => navigateToTab(id)}
                role="tab"
                type="button"
                variant="tab"
              >
                {label}
              </Button>
            ))}
          </div>
        )}
        {(loading || fieldsLoading) && <output class="text-slate-600">Loading person form…</output>}
        {!loading && !fieldsLoading && fieldsError && (
          <div class="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800" role="alert">
            <ErrorContent error={fieldsError} />
          </div>
        )}
        {!loading && !fieldsLoading && !fieldsError && clientId && loadedClient && (
          <>
            <div
              aria-labelledby="client-profile-tab"
              class="space-y-6"
              hidden={visibleActiveTab !== "profile"}
              id="client-profile-panel"
              role="tabpanel"
            >
              <AdminCard class="max-w-7xl">
                <form class="space-y-6" onSubmit={submit}>
                  {error && (
                    <div
                      class="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800"
                      role="alert"
                    >
                      <ErrorContent error={error} />
                    </div>
                  )}
                  {renderProfileFields()}
                  {renderSaveActions()}
                </form>
              </AdminCard>
              <AuditMetadata
                additionalDetails={[{ label: "Legacy ID", value: loadedClient.legacyId }]}
                audit={loadedClient}
              />
              <DangerZone
                buttonLabel="Delete person"
                className="max-w-7xl"
                disabled={saving}
                onDelete={() => void remove()}
              />
            </div>
            {loadedClient.roles.includes("client") && (
              <div
                aria-labelledby="client-visits-tab"
                hidden={visibleActiveTab !== "visits"}
                id="client-visits-panel"
                role="tabpanel"
              >
                {visibleActiveTab === "visits" && (
                  <ClientVisitsEditor
                    client={loadedClient}
                    onPersonUpdated={reloadClient}
                    personFields={fields}
                    visitId={visitId}
                  />
                )}
              </div>
            )}
          </>
        )}
        {!loading && !fieldsLoading && !fieldsError && (!clientId || !loadedClient) && (
          <AdminCard class="max-w-7xl">
            <form class="space-y-6" onSubmit={submit}>
              {error && (
                <div
                  class="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800"
                  role="alert"
                >
                  <ErrorContent error={error} />
                </div>
              )}
              <section
                aria-label="Participation roles"
                class="space-y-3"
                hidden={Boolean(createClientForOrder)}
              >
                <h2 class="text-lg font-semibold text-slate-900">Participation roles</h2>
                <div class="flex flex-wrap gap-x-5 gap-y-2">
                  {creatableRoles.map((role) => (
                    <label class="flex items-center gap-2 text-sm font-medium" key={role}>
                      <input
                        checked={values.roles.includes(role)}
                        type="checkbox"
                        onChange={(event) =>
                          updateValues((current) => ({
                            ...current,
                            roles: event.currentTarget.checked
                              ? [...new Set([...current.roles, role])]
                              : current.roles.filter((currentRole) => currentRole !== role),
                            ...(event.currentTarget.checked &&
                            role === "volunteer" &&
                            !current.status
                              ? { status: "active" }
                              : {}),
                          }))
                        }
                      />
                      {roleLabels[role]}
                    </label>
                  ))}
                </div>
              </section>
              {renderProfileFields()}
              {renderSaveActions()}
            </form>
          </AdminCard>
        )}
        {clientId && loadedClient?.roles.includes("client") && (
          <div
            aria-labelledby="client-visit-history-tab"
            class="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
            hidden={visibleActiveTab !== "visit-history"}
            id="client-visit-history-panel"
            role="tabpanel"
          >
            {visibleActiveTab === "visit-history" && (
              <>
                <ClientVisitHistory clientId={clientId} />
                <ClientServiceEligibility clientId={loadedClient.id} />
              </>
            )}
          </div>
        )}
        {canViewTimeEntries && clientId && loadedClient && (
          <div
            aria-labelledby="client-time-entries-tab"
            hidden={visibleActiveTab !== "time-entries"}
            id="client-time-entries-panel"
            role="tabpanel"
          >
            {visibleActiveTab === "time-entries" && (
              <AdminCard class="max-w-7xl">
                <VolunteerTimeEntries personId={clientId} />
              </AdminCard>
            )}
          </div>
        )}
        {canViewDonations && clientId && (
          <div
            aria-labelledby="client-donations-tab"
            hidden={visibleActiveTab !== "donations"}
            id="client-donations-panel"
            role="tabpanel"
          >
            {visibleActiveTab === "donations" && <DonationsPage personId={clientId} />}
          </div>
        )}
        {canManageOperations &&
          clientId &&
          loadedClient &&
          (loadedClient.roles.includes("client") || loadedClient.roles.includes("volunteer")) && (
            <div
              aria-labelledby="client-badges-tab"
              hidden={visibleActiveTab !== "badges"}
              id="client-badges-panel"
              role="tabpanel"
            >
              {visibleActiveTab === "badges" && loadedClient.roles.includes("client") && (
                <ClientBadgePanel
                  clientId={clientId}
                  displayName={formatName(loadedClient)}
                  preview={{
                    visible: visibleBadgePreview === "client",
                    onReady: () => setVisibleBadgePreview("client"),
                  }}
                />
              )}
              {visibleActiveTab === "badges" && loadedClient.roles.includes("volunteer") && (
                <VolunteerBadgePanel
                  displayName={formatName(loadedClient)}
                  isActive={loadedClient.status === "active"}
                  personId={clientId}
                  preview={{
                    visible: visibleBadgePreview === "volunteer",
                    onReady: () => setVisibleBadgePreview("volunteer"),
                  }}
                />
              )}
            </div>
          )}
        {clientId && loadedClient && (
          <div
            aria-labelledby="client-notes-files-tab"
            hidden={visibleActiveTab !== "notes-files"}
            id="client-notes-files-panel"
            role="tabpanel"
          >
            {visibleActiveTab === "notes-files" && (
              <EntityNotesAndFilesPanel entityId={clientId} entityType="person" />
            )}
          </div>
        )}
      </div>
    </>
  );
}

function isIncomeExpenseEntry(value: unknown): value is { label: string; amount: number } {
  return (
    typeof value === "object" &&
    value !== null &&
    "label" in value &&
    typeof value.label === "string" &&
    "amount" in value &&
    typeof value.amount === "number"
  );
}

function facilitySelection(facility: Facility): EntitySelection {
  return { id: facility.id, label: facility.name || facility.id };
}

function personFieldTab(key: string): PersonTab {
  if (
    householdFinanceKeys.has(key) ||
    [
      "facilityId",
      "intakeDate",
      "referralSource",
      "presentingNeed",
      "foodStampStatus",
      "documentation",
    ].includes(key)
  ) {
    return "visits";
  }
  return "profile";
}

function profilePersonValues(values: PersonCreate): PersonCreate {
  const {
    facilityId: _facilityId,
    income: _income,
    expense: _expense,
    foodStampStatus: _foodStampStatus,
    documentation: _documentation,
    intakeDate: _intakeDate,
    referralSource: _referralSource,
    presentingNeed: _presentingNeed,
    incomeTotal: _incomeTotal,
    expenseTotal: _expenseTotal,
    incomeBand: _incomeBand,
    ...profile
  } = values;
  return profile;
}

function personFormValues(client: Person): PersonCreate {
  return {
    ...emptyPerson,
    ...client,
    householdMembers: client.householdMembers.map(
      ({
        id: _id,
        personId: _personId,
        createdBy: _createdBy,
        createdAt: _createdAt,
        updatedBy: _updatedBy,
        updatedAt: _updatedAt,
        ...member
      }) => member,
    ),
  };
}
