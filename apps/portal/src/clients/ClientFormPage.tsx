import { useCallback, useEffect, useState } from "preact/hooks";
import { type Person, type PersonCreate } from "@thecaringplace/open-pantry-contracts";
import type { Facility, Household } from "@thecaringplace/open-pantry-contracts";
import { AdminCard } from "../components/AdminCard.js";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { DangerZone } from "../components/DangerZone.js";
import { EntityPicker, type EntitySelection } from "../components/EntityPicker.js";
import { PageHeading } from "../components/PageHeading.js";
import { ConfiguredCustomFields, ConfiguredFieldRenderer } from "../fields/ConfiguredFields.js";
import type { FormField } from "../fields/api.js";
import { useFormFields } from "../fields/useFormFields.js";
import { getFacility, listFacilitiesPage } from "../facilities/api.js";
import { getHousehold, listHouseholdsPage } from "../households/api.js";
import { createPerson, deletePerson, getPerson, updatePerson } from "../people/api.js";
import VisitsPage from "../visits/VisitsPage.js";
import { ClientServiceEligibility } from "./ClientServiceEligibility.js";
import { Button } from "@thecaringplace/open-pantry-ui";

const clientFieldGroups = [
  {
    title: "Household & facility",
    keys: ["householdId", "facilityId"],
  },
  {
    title: "Personal details",
    keys: [
      "birthday",
      "gender",
      "nationalityRace",
      "maritalStatus",
      "primaryLanguage",
      "veteran",
      "disabled",
    ],
  },
  {
    title: "Contact information",
    keys: ["email", "phone", "okToText"],
  },
  {
    title: "Record details",
    keys: ["legacyId"],
  },
] as const;

const emptyClient: PersonCreate = {
  roles: ["client"],
  firstName: "",
  middleName: "",
  lastName: "",
  birthday: null,
  gender: null,
  nationalityRace: null,
  maritalStatus: null,
  veteran: false,
  disabled: false,
  householdId: "",
  facilityId: null,
  legacyId: null,
  email: null,
  phone: null,
  okToText: false,
  primaryLanguage: "en",
  customFields: {},
};

export default function ClientFormPage({
  canManageUsers = false,
  canManageOperations = false,
  clientId,
}: {
  canManageUsers?: boolean;
  canManageOperations?: boolean;
  clientId?: string;
}) {
  const { fields, loading: fieldsLoading, error: fieldsError } = useFormFields("person");
  const initialHouseholdId = clientId
    ? null
    : new URLSearchParams(window.location.search).get("householdId");
  const [values, setValues] = useState(emptyClient);
  const [loadedClient, setLoadedClient] = useState<Person | null>(null);
  const [selectedHousehold, setSelectedHousehold] = useState<EntitySelection | null>(null);
  const [selectedFacility, setSelectedFacility] = useState<EntitySelection | null>(null);
  const [activeTab, setActiveTab] = useState<"edit" | "visits">("edit");
  const [loading, setLoading] = useState(Boolean(clientId || initialHouseholdId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadHouseholdPage = useCallback(
    (query: Parameters<typeof listHouseholdsPage>[0]) => listHouseholdsPage(query),
    [],
  );
  const loadFacilityPage = useCallback(
    (query: Parameters<typeof listFacilitiesPage>[0]) => listFacilitiesPage(query),
    [],
  );
  const visibleBuiltinFields = fields.filter((field) => field.isVisible && !field.isCustom);
  const nameKeys = new Set(["firstName", "middleName", "lastName"]);
  const nameFields = visibleBuiltinFields.filter((field) => nameKeys.has(field.key));
  const groupedKeys = new Set([...nameKeys, ...clientFieldGroups.flatMap(({ keys }) => keys)]);
  const groupedFields = clientFieldGroups.map(({ title, keys }) => ({
    title,
    fields: keys.flatMap((key) => {
      const field = visibleBuiltinFields.find((candidate) => candidate.key === key);
      return field ? [field] : [];
    }),
  }));
  const otherFields = visibleBuiltinFields.filter((field) => !groupedKeys.has(field.key));
  const visibleCustomFields = fields.some((field) => field.isCustom && field.isVisible);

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
      setValues((current) => ({ ...current, [field.key]: value }));
    };

    if (field.fieldType === "relationship" && field.referenceTarget === "households") {
      return (
        <EntityPicker<Household>
          emptyMessage="No households found."
          getId={(household) => household.id}
          getLabel={(household) => household.displayName || household.id}
          label={field.label}
          loadById={getHousehold}
          loadPage={loadHouseholdPage}
          required={field.isRequired}
          onSelect={(household) => {
            setSelectedHousehold(householdSelection(household));
            updateValue(household.id);
          }}
          selected={selectedHousehold}
        />
      );
    }

    if (field.fieldType === "relationship" && field.referenceTarget === "facilities") {
      return (
        <EntityPicker<Facility>
          emptyMessage="No facilities found."
          getId={(facility) => facility.id}
          getLabel={(facility) => facility.name || facility.id}
          label={field.label}
          loadById={getFacility}
          loadPage={loadFacilityPage}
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
    let active = true;
    if (clientId) {
      setLoading(true);
      setError(null);
      setActiveTab("edit");
      setLoadedClient(null);
      void getPerson(clientId)
        .then((client) => {
          if (!active) {
            return undefined;
          }
          setLoadedClient(client);
          setValues({
            firstName: client.firstName,
            middleName: client.middleName,
            lastName: client.lastName,
            birthday: client.birthday,
            gender: client.gender,
            nationalityRace: client.nationalityRace,
            maritalStatus: client.maritalStatus,
            veteran: client.veteran,
            disabled: client.disabled,
            householdId: client.householdId ?? "",
            facilityId: client.facilityId,
            legacyId: client.legacyId,
            email: client.email,
            phone: client.phone,
            okToText: client.okToText,
            primaryLanguage: client.primaryLanguage ?? "en",
            customFields: client.customFields,
            roles: client.roles,
          });
          setSelectedHousehold(
            client.householdId ? { id: client.householdId, label: "Resolving household…" } : null,
          );
          setSelectedFacility(
            client.facilityId ? { id: client.facilityId, label: "Resolving facility…" } : null,
          );
          return undefined;
        })
        .catch((cause: unknown) => {
          if (active) {
            setError(cause instanceof Error ? cause.message : "Unable to load client.");
          }
        })
        .finally(() => {
          if (active) {
            setLoading(false);
          }
        });
    } else if (initialHouseholdId) {
      setLoading(true);
      setError(null);
      setValues((current) => ({ ...current, householdId: initialHouseholdId }));
      setSelectedHousehold({ id: initialHouseholdId, label: "Resolving household…" });
      setLoading(false);
    }
    return () => {
      active = false;
    };
  }, [clientId, initialHouseholdId]);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const missingField = fields.find((field) => {
      if (
        !field.isVisible ||
        !field.isRequired ||
        field.isCustom ||
        field.fieldType === "boolean"
      ) {
        return false;
      }
      return !Object.entries(values).find(([key]) => key === field.key)?.[1];
    });
    if (missingField) {
      setError(`${missingField.label} is required.`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (clientId) {
        const clientDetails = {
          ...(values.firstName === undefined ? {} : { firstName: values.firstName }),
          ...(values.middleName === undefined ? {} : { middleName: values.middleName }),
          ...(values.lastName === undefined ? {} : { lastName: values.lastName }),
          ...(values.birthday === undefined ? {} : { birthday: values.birthday }),
          ...(values.gender === undefined ? {} : { gender: values.gender }),
          ...(values.nationalityRace === undefined
            ? {}
            : { nationalityRace: values.nationalityRace }),
          ...(values.maritalStatus === undefined ? {} : { maritalStatus: values.maritalStatus }),
          ...(values.veteran === undefined ? {} : { veteran: values.veteran }),
          ...(values.disabled === undefined ? {} : { disabled: values.disabled }),
          ...(values.householdId ? { householdId: values.householdId } : {}),
          ...(values.facilityId === undefined ? {} : { facilityId: values.facilityId }),
          ...(values.legacyId === undefined ? {} : { legacyId: values.legacyId }),
          ...(values.email === undefined ? {} : { email: values.email }),
          ...(values.phone === undefined ? {} : { phone: values.phone }),
          ...(values.okToText === undefined ? {} : { okToText: values.okToText }),
          ...(values.primaryLanguage ? { primaryLanguage: values.primaryLanguage } : {}),
          ...(values.customFields === undefined ? {} : { customFields: values.customFields }),
        };
        await updatePerson(clientId, clientDetails);
      } else {
        await createPerson(values);
      }
      window.location.assign("/portal/people");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save client.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!clientId || !window.confirm("Delete this client?")) {
      return;
    }
    try {
      await deletePerson(clientId);
      window.location.assign("/portal/people");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete client.");
    }
  }

  return (
    <>
      <PageHeading title={clientId ? "Manage person" : "Add person"} />
      <div
        class={
          clientId && loadedClient && !loading
            ? "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_14rem]"
            : "space-y-6"
        }
      >
        <div class="min-w-0 space-y-6">
          {clientId && loadedClient && !loading && (
            <div aria-label="Person sections" class="border-b border-slate-200" role="tablist">
              <Button
                variant="tab"
                aria-controls="client-edit-panel"
                aria-selected={activeTab === "edit"}

                id="client-edit-tab"
                onClick={() => setActiveTab("edit")}
                role="tab"
                type="button"
              >
                Person details
              </Button>
              <Button
                variant="tab"
                aria-controls="client-visits-panel"
                aria-selected={activeTab === "visits"}
                id="client-visits-tab"
                onClick={() => setActiveTab("visits")}
                role="tab"
                type="button"
              >
                Visits
              </Button>
            </div>
          )}
          <div
            aria-labelledby={clientId && loadedClient ? "client-edit-tab" : undefined}
            class="space-y-6"
            hidden={Boolean(clientId && loadedClient && activeTab !== "edit")}
            id={clientId && loadedClient ? "client-edit-panel" : undefined}
            role={clientId && loadedClient ? "tabpanel" : undefined}
          >
            <AdminCard class={clientId && loadedClient && !loading ? "min-w-0" : "max-w-5xl"}>
              {loading || fieldsLoading ? (
                <output class="text-slate-600">Loading client form…</output>
              ) : fieldsError ? (
                <p class="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800" role="alert">
                  {fieldsError}
                </p>
              ) : (
                <form class="space-y-6" onSubmit={submit}>
                  {error && (
                    <p
                      class="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800"
                      role="alert"
                    >
                      {error}
                    </p>
                  )}
                  <div class="space-y-6">
                    {!clientId && (
                      <section aria-label="Participation roles" class="space-y-3">
                        <h2 class="text-lg font-semibold text-slate-900">Participation roles</h2>
                        <label class="flex items-center gap-2 text-sm font-medium">
                          <input checked disabled type="checkbox" />
                          Client
                        </label>
                        <label class="flex items-center gap-2 text-sm font-medium">
                          <input
                            checked={values.roles.includes("volunteer")}
                            type="checkbox"
                            onChange={(event) =>
                              setValues((current) => ({
                                ...current,
                                roles: event.currentTarget.checked
                                  ? [...new Set([...current.roles, "volunteer" as const])]
                                  : current.roles.filter((role) => role !== "volunteer"),
                                ...(event.currentTarget.checked && !current.status
                                  ? { status: "active" }
                                  : {}),
                              }))
                            }
                          />
                          Volunteer
                        </label>
                        {values.roles.includes("volunteer") && (
                          <label class="block max-w-sm space-y-1.5 text-sm font-medium">
                            <span>Volunteer status</span>
                            <select
                              class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                              required
                              value={values.status ?? "active"}
                              onChange={(event) =>
                                setValues((current) => ({
                                  ...current,
                                  status: event.currentTarget.value,
                                }))
                              }
                            >
                              <option value="active">Active</option>
                              <option value="inactive">Inactive</option>
                              <option value="suspended">Suspended</option>
                            </select>
                          </label>
                        )}
                      </section>
                    )}
                    {nameFields.length > 0 && (
                      <section aria-labelledby="client-name-heading" class="space-y-3">
                        <h2 class="text-lg font-semibold text-slate-900" id="client-name-heading">
                          Name
                        </h2>
                        <div class="grid gap-4 sm:grid-cols-3">
                          {nameFields.map((field) => (
                            <div key={field.key}>{renderField(field)}</div>
                          ))}
                        </div>
                      </section>
                    )}
                    {groupedFields.map(
                      ({ title, fields: groupFields }) =>
                        groupFields.length > 0 && (
                          <section aria-label={title} class="space-y-3" key={title}>
                            <h2 class="text-lg font-semibold text-slate-900">{title}</h2>
                            <div class="grid gap-4 sm:grid-cols-2">
                              {groupFields.map((field) => (
                                <div key={field.key}>{renderField(field)}</div>
                              ))}
                            </div>
                          </section>
                        ),
                    )}
                    {otherFields.length > 0 && (
                      <section aria-label="Other details" class="space-y-3">
                        <h2 class="text-lg font-semibold text-slate-900">Other details</h2>
                        <div class="grid gap-4 sm:grid-cols-2">
                          {otherFields.map((field) => (
                            <div key={field.key}>{renderField(field)}</div>
                          ))}
                        </div>
                      </section>
                    )}
                    {visibleCustomFields && (
                      <section aria-label="Additional fields" class="space-y-3">
                        <h2 class="text-lg font-semibold text-slate-900">Additional fields</h2>
                        <div class="grid gap-4 sm:grid-cols-2">
                          <ConfiguredCustomFields
                            fields={fields}
                            values={values.customFields ?? {}}
                            onChange={(customFields) =>
                              setValues((current) => ({ ...current, customFields }))
                            }
                          />
                        </div>
                      </section>
                    )}
                  </div>
                  <div class="flex flex-wrap gap-3">
                    <Button variant="primary" disabled={saving}>
                      {saving ? "Saving…" : clientId ? "Save client" : "Create client"}
                    </Button>
                    <a
                      class="rounded-lg border border-slate-300 px-4 py-2 font-semibold"
                      href="/portal/people"
                    >
                      Cancel
                    </a>
                  </div>
                </form>
              )}
            </AdminCard>
            {loadedClient && !loading && <AuditMetadata audit={loadedClient} />}
            {clientId && !loading && !fieldsLoading && !fieldsError && (
              <DangerZone
                buttonLabel="Delete client"
                className="mt-6 max-w-5xl"
                disabled={saving}
                onDelete={() => void remove()}
              />
            )}
          </div>
          {clientId && loadedClient && (
            <div
              aria-labelledby="client-visits-tab"
              hidden={activeTab !== "visits"}
              id="client-visits-panel"
              role="tabpanel"
            >
              {activeTab === "visits" && (
                <VisitsPage
                  canManageOperations={canManageOperations}
                  canManageUsers={canManageUsers}
                  clientId={clientId}
                />
              )}
            </div>
          )}
        </div>
        {clientId && loadedClient && !loading && (
          <div class="min-w-0">
            <ClientServiceEligibility clientId={loadedClient.id} />
          </div>
        )}
      </div>
    </>
  );
}

function householdSelection(household: Household): EntitySelection {
  return { id: household.id, label: household.displayName || household.id };
}

function facilitySelection(facility: Facility): EntitySelection {
  return { id: facility.id, label: facility.name || facility.id };
}
