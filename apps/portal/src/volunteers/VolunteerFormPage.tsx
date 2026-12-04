import type { JSX } from "preact";
import { useCallback, useEffect, useState } from "preact/hooks";
import { Button, Notice } from "@thecaringplace/open-pantry-ui";
import {
  languageOptions,
  type Household,
  type PersonCreate,
  type Person,
  type PersonUpdate,
  type PersonSelfUpdate,
} from "@thecaringplace/open-pantry-contracts";
import { getCurrentPerson, updateCurrentPerson, getPerson, updatePerson } from "../people/api.js";
import { PageHeading } from "../components/PageHeading.js";
import { AdminCard } from "../components/AdminCard.js";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { VolunteerTimeEntries } from "./VolunteerTimeEntries.js";
import { createPerson } from "../people/api.js";
import { EntityPicker, type EntitySelection } from "../components/EntityPicker.js";
import { getHousehold, listHouseholdsPage } from "../households/api.js";

const emptyVolunteer: PersonCreate = {
  roles: ["volunteer"],
  firstName: "",
  middleName: "",
  lastName: "",
  birthday: null,
  address1: null,
  address2: null,
  city: null,
  region: null,
  postalCode: null,
  email: null,
  phone: null,
  emergencyContactName: null,
  emergencyContactPhone: null,
  status: "active",
  languages: [],
  customFields: {},
};

type VolunteerTextFieldKey = Exclude<
  keyof PersonCreate,
  | "roles"
  | "household"
  | "householdId"
  | "primaryLanguage"
  | "languages"
  | "customFields"
  | "status"
  | "veteran"
  | "disabled"
  | "okToText"
>;

function volunteerUpdatePayload(values: PersonCreate): PersonUpdate {
  return {
    ...(values.firstName === undefined ? {} : { firstName: values.firstName }),
    ...(values.middleName === undefined ? {} : { middleName: values.middleName }),
    ...(values.lastName === undefined ? {} : { lastName: values.lastName }),
    ...(values.birthday === undefined ? {} : { birthday: values.birthday }),
    ...(values.address1 === undefined ? {} : { address1: values.address1 }),
    ...(values.address2 === undefined ? {} : { address2: values.address2 }),
    ...(values.city === undefined ? {} : { city: values.city }),
    ...(values.region === undefined ? {} : { region: values.region }),
    ...(values.postalCode === undefined ? {} : { postalCode: values.postalCode }),
    ...(values.email === undefined ? {} : { email: values.email }),
    ...(values.phone === undefined ? {} : { phone: values.phone }),
    ...(values.emergencyContactName === undefined
      ? {}
      : { emergencyContactName: values.emergencyContactName }),
    ...(values.emergencyContactPhone === undefined
      ? {}
      : { emergencyContactPhone: values.emergencyContactPhone }),
    status: values.status ?? "active",
    languages: values.languages ?? [],
    customFields: values.customFields ?? {},
  };
}

function volunteerSelfUpdatePayload(values: PersonCreate): PersonSelfUpdate {
  const { status: _status, ...profile } = volunteerUpdatePayload(values);
  return profile;
}

export default function VolunteerFormPage({
  canManageOperations = false,
  canManageUsers = false,
  canReadContent = false,
  canWriteContent = false,
  personId,
  self = false,
}: {
  canManageOperations?: boolean;
  canManageUsers?: boolean;
  canReadContent?: boolean;
  canWriteContent?: boolean;
  personId?: string;
  self?: boolean;
}) {
  const [values, setValues] = useState<PersonCreate>(emptyVolunteer);
  const [volunteer, setVolunteer] = useState<Person | null>(null);
  const [selectedHousehold, setSelectedHousehold] = useState<EntitySelection | null>(null);
  const [loading, setLoading] = useState(Boolean(personId) || self);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"profile" | "time-entries">("profile");
  const canViewTimeEntries = Boolean(
    personId && canManageUsers && canReadContent && canWriteContent,
  );
  const loadHouseholdPage = useCallback(
    (query: Parameters<typeof listHouseholdsPage>[0]) => listHouseholdsPage(query),
    [],
  );

  useEffect(() => {
    setActiveTab("profile");
  }, [personId]);

  useEffect(() => {
    let active = true;
    if (personId || self) {
      void (async () => {
        try {
          const record = self ? await getCurrentPerson() : await getPerson(personId!);
          if (!record) {
            throw new Error(
              "Your account is not associated with a volunteer record. Ask an administrator to link it.",
            );
          }
          if (active) {
            setVolunteer(record);
            const {
              id: _id,
              userId: _userId,
              createdBy: _createdBy,
              createdAt: _createdAt,
              updatedBy: _updatedBy,
              updatedAt: _updatedAt,
              birthdayMonth: _month,
              birthdayDay: _day,
              ...profile
            } = record;
            setValues({ ...profile, roles: record.roles, status: profile.status ?? "active" });
            setSelectedHousehold(
              record.householdId ? { id: record.householdId, label: "Resolving household…" } : null,
            );
          }
        } catch (reason) {
          if (active) {
            setError(reason instanceof Error ? reason.message : "Unable to load volunteer.");
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      })();
    }
    return () => {
      active = false;
    };
  }, [self, personId]);

  function setTextField(key: VolunteerTextFieldKey, value: string) {
    setValues((current) => ({
      ...current,
      [key]: key === "middleName" ? value : value || null,
    }));
  }

  async function submit(event: JSX.TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const saved = self
        ? await updateCurrentPerson(volunteerSelfUpdatePayload(values))
        : personId
          ? await updatePerson(personId, volunteerUpdatePayload(values))
          : await createPerson(values);
      if (!self && !personId) {
        window.location.assign(`/portal/people/${encodeURIComponent(saved.id)}`);
      } else {
        setVolunteer(saved);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save volunteer.");
    } finally {
      setBusy(false);
    }
  }

  const textField = (key: VolunteerTextFieldKey, label: string, type = "text") => (
    <label class="block space-y-1.5 text-sm font-medium" key={key}>
      <span>{label}</span>
      <input
        class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
        type={type}
        value={typeof values[key] === "string" ? values[key] : ""}
        onInput={(event) => setTextField(key, event.currentTarget.value)}
      />
    </label>
  );

  return (
    <>
      <PageHeading
        title={self ? "My volunteer profile" : personId ? "Manage person" : "Add person"}
      />
      {!self && (
        <a class="text-sm font-semibold text-brand-primary hover:underline" href="/portal/people">
          ← All people
        </a>
      )}
      {canViewTimeEntries && (
        <div aria-label="Volunteer sections" class="border-b border-slate-200" role="tablist">
          <Button
            variant="tab"
            aria-controls="volunteer-profile-panel"
            aria-selected={activeTab === "profile"}
            id="volunteer-profile-tab"
            onClick={() => setActiveTab("profile")}
            role="tab"
            type="button"
          >
            Volunteer profile
          </Button>
          <Button
            variant="tab"
            aria-controls="volunteer-time-entries-panel"
            aria-selected={activeTab === "time-entries"}
            id="volunteer-time-entries-tab"
            onClick={() => setActiveTab("time-entries")}
            role="tab"
            type="button"
          >
            Time entries
          </Button>
        </div>
      )}
      <div
        aria-labelledby={canViewTimeEntries ? "volunteer-profile-tab" : undefined}
        class={canViewTimeEntries ? "space-y-6" : ""}
        hidden={canViewTimeEntries && activeTab !== "profile"}
        id={canViewTimeEntries ? "volunteer-profile-panel" : undefined}
        role={canViewTimeEntries ? "tabpanel" : undefined}
      >
        <AdminCard class="max-w-4xl space-y-5">
          {error && (
            <Notice role="alert" tone="warning">
              {error}
            </Notice>
          )}
          {loading ? (
            <output>Loading volunteer…</output>
          ) : (
            <form class="space-y-5" onSubmit={(event) => void submit(event)}>
              <section class="space-y-3">
                <h2 class="text-lg font-semibold">Volunteer details</h2>
                <div class="grid gap-4 sm:grid-cols-3">
                  {textField("firstName", "First name")}
                  {textField("middleName", "Middle name")}
                  {textField("lastName", "Last name")}
                </div>
                <div class="grid gap-4 sm:grid-cols-3">
                  {textField("birthday", "Birthday", "date")}
                  {textField("email", "Email", "email")}
                  {textField("phone", "Phone", "tel")}
                </div>
                {!self && (
                  <label class="block space-y-1.5 text-sm font-medium">
                    <span>Status</span>
                    <select
                      class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                      value={values.status ?? "active"}
                      onChange={(event) =>
                        setValues((current) => ({ ...current, status: event.currentTarget.value }))
                      }
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                      <option value="suspended">Suspended</option>
                    </select>
                  </label>
                )}
              </section>
              <section class="space-y-3">
                <h2 class="text-lg font-semibold">Address</h2>
                <div class="grid gap-4 sm:grid-cols-2">
                  {textField("address1", "Street address")}
                  {textField("address2", "Apartment / suite")}
                  {textField("city", "City")}
                  {textField("region", "State / region")}
                  {textField("postalCode", "Postal code")}
                </div>
              </section>
              {!self && !personId && (
                <section class="space-y-3">
                  <h2 class="text-lg font-semibold">Participation roles</h2>
                  <label class="flex items-center gap-2 text-sm font-medium">
                    <input checked disabled type="checkbox" />
                    Volunteer
                  </label>
                  <label class="flex items-center gap-2 text-sm font-medium">
                    <input
                      checked={values.roles.includes("client")}
                      type="checkbox"
                      onChange={(event) =>
                        setValues((current) => ({
                          ...current,
                          roles: event.currentTarget.checked
                            ? [...new Set([...current.roles, "client" as const])]
                            : current.roles.filter((role) => role !== "client"),
                        }))
                      }
                    />
                    Client
                  </label>
                  {values.roles.includes("client") && (
                    <div class="grid gap-4 sm:grid-cols-2">
                      <EntityPicker<Household>
                        emptyMessage="No households found."
                        getId={(household) => household.id}
                        getLabel={(household) => household.displayName || household.id}
                        label="Household"
                        loadById={getHousehold}
                        loadPage={loadHouseholdPage}
                        required
                        onSelect={(household) => {
                          setSelectedHousehold({
                            id: household.id,
                            label: household.displayName || household.id,
                          });
                          setValues((current) => ({ ...current, householdId: household.id }));
                        }}
                        selected={selectedHousehold}
                      />
                      <label class="block space-y-1.5 text-sm font-medium">
                        <span>Primary language</span>
                        <select
                          class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                          required
                          value={values.primaryLanguage ?? ""}
                          onChange={(event) =>
                            setValues((current) => ({
                              ...current,
                              primaryLanguage: event.currentTarget.value || null,
                            }))
                          }
                        >
                          <option value="">Select a language</option>
                          {languageOptions.map((language) => (
                            <option key={language.value} value={language.value}>
                              {language.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                </section>
              )}
              <section class="space-y-3">
                <h2 class="text-lg font-semibold">Emergency contact</h2>
                <div class="grid gap-4 sm:grid-cols-2">
                  {textField("emergencyContactName", "Name")}
                  {textField("emergencyContactPhone", "Phone", "tel")}
                </div>
              </section>
              <Button variant="primary" disabled={busy}>
                {busy ? "Saving…" : self ? "Save my profile" : "Save volunteer"}
              </Button>
            </form>
          )}
          {volunteer && <AuditMetadata audit={volunteer} />}
        </AdminCard>
      </div>
      {canViewTimeEntries && (
        <div
          aria-labelledby="volunteer-time-entries-tab"
          hidden={activeTab !== "time-entries"}
          id="volunteer-time-entries-panel"
          role="tabpanel"
        >
          {activeTab === "time-entries" && personId && (
            <VolunteerTimeEntries
              canManageOperations={canManageOperations}
              canWriteContent={canWriteContent}
              personId={personId}
            />
          )}
        </div>
      )}
    </>
  );
}
