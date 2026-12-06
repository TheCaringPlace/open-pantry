import { useCallback, useEffect, useState } from "preact/hooks";
import type { JSX, TargetedInputEvent } from "preact";
import type { Person } from "@thecaringplace/open-pantry-contracts";
import { Button, Notice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import { createPerson, getPerson, updatePerson } from "./api.js";
import { PersonRoleControl } from "./PersonRoleControl.js";
import DonationsPage from "../donations/DonationsPage.js";
import { VolunteerTimeEntries } from "../volunteers/VolunteerTimeEntries.js";
import { EntityNotesAndFilesPanel } from "../components/EntityNotesAndFilesPanel.js";
import {
  clearPersonFormDraft,
  getPersonFormDraft,
  savePersonFormDraft,
} from "./personFormDrafts.js";

type DonorProfile = Pick<
  Person,
  | "firstName"
  | "middleName"
  | "lastName"
  | "email"
  | "phone"
  | "alternatePhone"
  | "address1"
  | "address2"
  | "city"
  | "region"
  | "postalCode"
>;

const emptyDonor: DonorProfile = {
  firstName: "",
  middleName: "",
  lastName: "",
  email: null,
  phone: null,
  alternatePhone: null,
  address1: null,
  address2: null,
  city: null,
  region: null,
  postalCode: null,
};

export default function DonorFormPage({
  canManageOperations,
  canManageFundraising,
  canManageUsers,
  canReadContent,
  canWriteContent,
  personId,
  initialTab = "profile",
  onPersonUpdated,
}: {
  canManageOperations: boolean;
  canManageFundraising: boolean;
  canManageUsers: boolean;
  canReadContent: boolean;
  canWriteContent: boolean;
  personId?: string;
  initialTab?: "profile" | "notes-files" | "time-entries" | "donations";
  onPersonUpdated?: (person: Person) => void;
}) {
  const [person, setPerson] = useState<Person | null>(null);
  const [values, setValuesState] = useState<DonorProfile>(emptyDonor);
  const [loading, setLoading] = useState(Boolean(personId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState(initialTab);

  const canViewDonations = Boolean(
    personId && person?.roles.includes("donor") && canManageFundraising,
  );
  const canViewTimeEntries = Boolean(
    personId &&
    person?.roles.includes("volunteer") &&
    canManageUsers &&
    canReadContent &&
    canWriteContent,
  );
  const availableTabs = [
    { id: "profile" as const, label: "Basic demographics" },
    ...(personId && person ? [{ id: "notes-files" as const, label: "Notes & files" }] : []),
    ...(canViewTimeEntries ? [{ id: "time-entries" as const, label: "Time entries" }] : []),
    ...(canViewDonations ? [{ id: "donations" as const, label: "Donations" }] : []),
  ];
  const visibleActiveTab = availableTabs.some(({ id }) => id === activeTab) ? activeTab : "profile";

  const updateValues = useCallback(
    (next: DonorProfile | ((current: DonorProfile) => DonorProfile)) => {
      setValuesState((current) => {
        const updated = typeof next === "function" ? next(current) : next;
        if (personId) {
          savePersonFormDraft(personId, updated);
        }
        return updated;
      });
    },
    [personId],
  );

  function handlePersonUpdated(updated: Person) {
    setPerson(updated);
    onPersonUpdated?.(updated);
  }

  useEffect(() => {
    let active = true;
    if (!personId) {
      return () => {
        active = false;
      };
    }
    setLoading(true);
    void getPerson(personId)
      .then((loaded) => {
        if (active) {
          setPerson(loaded);
          updateValues({
            ...profileValues(loaded),
            ...getPersonFormDraft(personId),
          });
        }
        return loaded;
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Unable to load donor.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [personId, updateValues]);

  useEffect(() => {
    if (!personId || !person || activeTab === visibleActiveTab) {
      return;
    }
    setActiveTab(visibleActiveTab);
    const tabPath = {
      profile: "",
      "notes-files": "/notes-files",
      "time-entries": "/time-entries",
      donations: "/donations",
    }[visibleActiveTab];
    const path = `/portal/people/${encodeURIComponent(personId)}${tabPath}`;
    if (window.location.pathname !== path) {
      window.history.replaceState({}, "", path);
    }
  }, [activeTab, person, personId, visibleActiveTab]);

  function navigateToTab(tab: "profile" | "notes-files" | "time-entries" | "donations") {
    if (visibleActiveTab === tab) {
      return;
    }
    setActiveTab(tab);
    if (!personId) {
      return;
    }
    const tabPath = {
      profile: "",
      "notes-files": "/notes-files",
      "time-entries": "/time-entries",
      donations: "/donations",
    }[tab];
    const path = `/portal/people/${encodeURIComponent(personId)}${tabPath}`;
    if (window.location.pathname !== path) {
      window.history.pushState({}, "", path);
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const saved = personId
        ? await updatePerson(personId, values)
        : await createPerson({ ...values, roles: ["donor"], householdMembers: [] });
      if (!personId) {
        window.location.assign(`/portal/people/${encodeURIComponent(saved.id)}`);
        return;
      }
      setPerson(saved);
      setValuesState(profileValues(saved));
      clearPersonFormDraft(personId);
      onPersonUpdated?.(saved);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save donor.");
    } finally {
      setSaving(false);
    }
  }

  function field(key: keyof DonorProfile, label: string, type: "text" | "email" | "tel" = "text") {
    const value = values[key];
    const inputProps = {
      class: "min-h-11 w-full rounded-lg border border-slate-300 px-3",
      onInput: (event: TargetedInputEvent<HTMLInputElement>) =>
        updateValues((current) => ({
          ...current,
          [key]: event.currentTarget.value || (key === "middleName" ? "" : null),
        })),
      required: key === "firstName" || key === "lastName",
      value: value ?? "",
    };
    let inputType: "text" | "email" | "tel" = "text";
    if (type === "email") {
      inputType = "email";
    } else if (type === "tel") {
      inputType = "tel";
    }
    let input: JSX.Element = <input {...inputProps} type="text" />;
    if (inputType === "email") {
      input = <input {...inputProps} type="email" />;
    } else if (inputType === "tel") {
      input = <input {...inputProps} type="tel" />;
    }
    return (
      <label class="block space-y-1.5 text-sm font-medium" key={key}>
        <span>{label}</span>
        {input}
      </label>
    );
  }

  return (
    <>
      {personId && (
        <a class="text-sm font-semibold text-brand-primary hover:underline" href="/portal/people">
          ← All People
        </a>
      )}
      <PageHeading
        action={
          personId && person && onPersonUpdated ? (
            <PersonRoleControl
              canManageFundraising={canManageFundraising}
              canManageOperations={canManageOperations}
              canWriteContent={canWriteContent}
              onPersonUpdated={handlePersonUpdated}
              person={person}
            />
          ) : undefined
        }
        title={personId ? "Manage donor" : "Add donor"}
      />
      {personId && person && availableTabs.length > 1 && (
        <div
          aria-label="Person sections"
          class="flex flex-wrap border-b border-slate-200"
          role="tablist"
        >
          {availableTabs.map(({ id, label }) => (
            <Button
              aria-controls={`donor-${id}-panel`}
              aria-selected={visibleActiveTab === id}
              id={`donor-${id}-tab`}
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
      <div
        aria-labelledby={personId && availableTabs.length > 1 ? "donor-profile-tab" : undefined}
        hidden={Boolean(personId && visibleActiveTab !== "profile")}
        id="donor-profile-panel"
        role={personId ? "tabpanel" : undefined}
      >
        <AdminCard class="max-w-4xl space-y-5">
          {error && (
            <Notice role="alert" tone="warning">
              {error}
            </Notice>
          )}
          {loading ? (
            <output>Loading donor…</output>
          ) : (
            <form class="space-y-5" onSubmit={(event) => void submit(event)}>
              <section class="space-y-3">
                <h2 class="text-lg font-semibold">Donor details</h2>
                <div class="grid gap-4 sm:grid-cols-3">
                  {field("firstName", "First name")}
                  {field("middleName", "Middle name")}
                  {field("lastName", "Last name")}
                </div>
                <div class="grid gap-4 sm:grid-cols-3">
                  {field("email", "Email", "email")}
                  {field("phone", "Phone", "tel")}
                  {field("alternatePhone", "Alternate phone", "tel")}
                </div>
              </section>
              <section class="space-y-3">
                <h2 class="text-lg font-semibold">Address</h2>
                <div class="grid gap-4 sm:grid-cols-2">
                  {field("address1", "Street address")}
                  {field("address2", "Apartment / suite")}
                  {field("city", "City")}
                  {field("region", "State / region")}
                  {field("postalCode", "Postal code")}
                </div>
              </section>
              <div class="flex flex-wrap gap-3 border-t border-slate-200 pt-5">
                <Button variant="primary" disabled={saving}>
                  {(() => {
                    if (saving) {
                      return "Saving…";
                    }
                    if (personId) {
                      return "Save donor";
                    }
                    return "Create donor";
                  })()}
                </Button>
                <a
                  class="inline-flex min-h-9 items-center rounded-lg border border-slate-300 px-4 py-1 font-semibold"
                  href="/portal/people"
                >
                  Cancel
                </a>
              </div>
            </form>
          )}
        </AdminCard>
      </div>
      {canViewTimeEntries && personId && (
        <div
          aria-labelledby="donor-time-entries-tab"
          hidden={visibleActiveTab !== "time-entries"}
          id="donor-time-entries-panel"
          role="tabpanel"
        >
          {visibleActiveTab === "time-entries" && (
            <VolunteerTimeEntries
              canManageOperations={canManageOperations}
              canWriteContent={canWriteContent}
              personId={personId}
            />
          )}
        </div>
      )}
      {canViewDonations && personId && (
        <div
          aria-labelledby="donor-donations-tab"
          hidden={visibleActiveTab !== "donations"}
          id="donor-donations-panel"
          role="tabpanel"
        >
          {visibleActiveTab === "donations" && <DonationsPage personId={personId} />}
        </div>
      )}
      {personId && person && (
        <div
          aria-labelledby="donor-notes-files-tab"
          hidden={visibleActiveTab !== "notes-files"}
          id="donor-notes-files-panel"
          role="tabpanel"
        >
          {visibleActiveTab === "notes-files" && (
            <EntityNotesAndFilesPanel entityId={personId} entityType="person" />
          )}
        </div>
      )}
    </>
  );
}

function profileValues(person: Person): DonorProfile {
  return {
    firstName: person.firstName,
    middleName: person.middleName,
    lastName: person.lastName,
    email: person.email,
    phone: person.phone,
    alternatePhone: person.alternatePhone,
    address1: person.address1,
    address2: person.address2,
    city: person.city,
    region: person.region,
    postalCode: person.postalCode,
  };
}
