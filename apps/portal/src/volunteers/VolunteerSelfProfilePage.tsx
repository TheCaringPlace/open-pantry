import { h } from "preact";
import type { HTMLInputTypeAttribute, LooseInputHTMLAttributes, TargetedEvent } from "preact";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { ErrorContent, Button, Notice } from "@thecaringplace/open-pantry-ui";
import {
  formatName,
  type PersonCreate,
  type Person,
  type PersonUpdate,
  type PersonSelfUpdate,
} from "@thecaringplace/open-pantry-contracts";
import { getCurrentPerson, getPerson, updateCurrentPerson, updatePerson } from "../people/api.js";
import { PageHeading } from "../components/PageHeading.js";
import { AdminCard } from "../components/AdminCard.js";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { VolunteerTimeEntries } from "./VolunteerTimeEntries.js";
import { createPerson } from "../people/api.js";
import { useRecentItem } from "../home/useRecentItem.js";
import { EntityNotesAndFilesPanel } from "../components/EntityNotesAndFilesPanel.js";
import { VolunteerBadgePanel } from "./VolunteerBadgePanel.js";
import { PersonRoleControl } from "../people/PersonRoleControl.js";
import {
  clearPersonFormDraft,
  getPersonFormDraft,
  savePersonFormDraft,
} from "../people/personFormDrafts.js";

const emptyVolunteer: PersonCreate = {
  roles: ["volunteer"],
  householdMembers: [],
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
  alternatePhone: null,
  status: "active",
  customFields: {},
};

type VolunteerTextFieldKey =
  | "firstName"
  | "middleName"
  | "lastName"
  | "birthday"
  | "address1"
  | "address2"
  | "city"
  | "region"
  | "postalCode"
  | "email"
  | "phone"
  | "alternatePhone";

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
    ...(values.alternatePhone === undefined ? {} : { alternatePhone: values.alternatePhone }),
    status: values.status ?? "active",
    customFields: values.customFields ?? {},
  };
}

function volunteerSelfUpdatePayload(values: PersonCreate): PersonSelfUpdate {
  const { status: _status, ...profile } = volunteerUpdatePayload(values);
  return profile;
}

export default function VolunteerSelfProfilePage({
  canManageOperations = false,
  canManageFundraising = false,
  canManageUsers = false,
  canReadContent = false,
  canWriteContent = false,
  personId,
  initialTab = "profile",
  self = false,
  onPersonUpdated,
}: {
  canManageOperations?: boolean;
  canManageFundraising?: boolean;
  canManageUsers?: boolean;
  canReadContent?: boolean;
  canWriteContent?: boolean;
  personId?: string;
  initialTab?: "profile" | "notes-files" | "time-entries" | "badges";
  self?: boolean;
  onPersonUpdated?: (person: Person) => void;
}) {
  useRecentItem(self ? { type: "page", link: "/portal/my-volunteer" } : null);
  const [values, setValuesState] = useState<PersonCreate>(emptyVolunteer);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const queryClient = useQueryClient();
  const volunteerKey = self ? ["current-person"] : ["people", personId];
  const volunteerQuery = useQuery({
    queryKey: volunteerKey,
    queryFn: () => (self ? getCurrentPerson() : getPerson(personId ?? "")),
    enabled: Boolean(self || personId),
  });
  const volunteer = volunteerQuery.data ?? null;
  const loading = Boolean((self || personId) && volunteerQuery.isLoading);
  const initializedForRef = useRef<string | null>(null);
  const saveMutation = useMutation({
    mutationFn: async ({
      mode,
      id,
      profile,
    }: {
      mode: "self" | "update" | "create";
      id?: string;
      profile: PersonCreate;
    }) => {
      if (mode === "self") {
        return updateCurrentPerson(volunteerSelfUpdatePayload(profile));
      }
      if (mode === "update") {
        return updatePerson(id ?? "", volunteerUpdatePayload(profile));
      }
      return createPerson(profile);
    },
    onSuccess: async (saved, variables) => {
      if (variables.mode === "self" || variables.mode === "update") {
        queryClient.setQueryData(volunteerKey, saved);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["people"] }),
        queryClient.invalidateQueries({ queryKey: ["current-person"] }),
      ]);
    },
  });
  const [activeTab, setActiveTab] = useState<"profile" | "notes-files" | "time-entries" | "badges">(
    initialTab,
  );
  const canViewTimeEntries = Boolean(
    personId &&
    volunteer?.roles.includes("volunteer") &&
    canManageUsers &&
    canReadContent &&
    canWriteContent,
  );
  const canViewNotesFiles = Boolean(personId && volunteer && !self);
  const canViewBadges = Boolean(
    personId && !self && canManageOperations && volunteer?.roles.includes("volunteer"),
  );
  let visibleActiveTab: "profile" | "notes-files" | "time-entries" | "badges" = "profile";
  if (canViewNotesFiles && activeTab === "notes-files") {
    visibleActiveTab = "notes-files";
  } else if (canViewTimeEntries && activeTab === "time-entries") {
    visibleActiveTab = "time-entries";
  } else if (canViewBadges && activeTab === "badges") {
    visibleActiveTab = "badges";
  }

  const updateValues = useCallback(
    (next: PersonCreate | ((current: PersonCreate) => PersonCreate)) => {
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
    queryClient.setQueryData(volunteerKey, updated);
    updateValues((current) => ({ ...current, roles: updated.roles }));
    onPersonUpdated?.(updated);
  }

  function navigateToTab(tab: "profile" | "notes-files" | "time-entries" | "badges") {
    setActiveTab(tab);
    if (!personId) {
      return;
    }
    const path = `/portal/people/${encodeURIComponent(personId)}${tab === "profile" ? "" : `/${tab}`}`;
    if (window.location.pathname !== path) {
      window.history.pushState({}, "", path);
    }
  }

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, personId]);

  useEffect(() => {
    const key = self ? "self" : (personId ?? "new");
    if (initializedForRef.current === key || loading) {
      return;
    }
    if (volunteerQuery.error) {
      setError(
        volunteerQuery.error instanceof Error ? volunteerQuery.error : "Unable to load volunteer.",
      );
      initializedForRef.current = key;
      return;
    }
    if ((self || personId) && !volunteer) {
      setError(
        "Your account is not associated with a volunteer record. Ask an administrator to link it.",
      );
      initializedForRef.current = key;
      return;
    }
    initializedForRef.current = key;
    if (!volunteer) {
      return;
    }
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
    } = volunteer;
    const draft = personId ? getPersonFormDraft(personId) : null;
    updateValues({
      ...profile,
      ...draft,
      roles: volunteer.roles,
      status: draft?.status ?? profile.status ?? "active",
    });
  }, [loading, personId, self, updateValues, volunteer, volunteerQuery.error]);

  function setTextField(key: VolunteerTextFieldKey, value: string) {
    updateValues((current) => ({
      ...current,
      [key]: key === "middleName" ? value : value || null,
    }));
  }

  async function submit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      let saved: Person;
      if (self) {
        saved = await saveMutation.mutateAsync({ mode: "self", profile: values });
      } else if (personId) {
        saved = await saveMutation.mutateAsync({ mode: "update", id: personId, profile: values });
      } else {
        saved = await saveMutation.mutateAsync({ mode: "create", profile: values });
      }
      if (!self && !personId) {
        window.location.assign(`/portal/people/${encodeURIComponent(saved.id)}`);
      } else {
        queryClient.setQueryData(["people", saved.id], saved);
        if (personId) {
          clearPersonFormDraft(personId);
        }
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to save volunteer.");
    } finally {
      setBusy(false);
    }
  }

  const textField = (
    key: VolunteerTextFieldKey,
    label: string,
    type: HTMLInputTypeAttribute = "text",
  ) => {
    const inputProps: LooseInputHTMLAttributes = {
      class: "min-h-11 w-full rounded-lg border border-slate-300 px-3",
      type,
      value: typeof values[key] === "string" ? values[key] : "",
      onInput: (event) => setTextField(key, event.currentTarget.value),
    };

    return (
      <label class="block space-y-1.5 text-sm font-medium" key={key}>
        <span>{label}</span>
        {h("input", inputProps)}
      </label>
    );
  };

  return (
    <>
      {!self && (
        <a class="text-sm font-semibold text-brand-primary hover:underline" href="/portal/people">
          ← All People
        </a>
      )}
      <PageHeading
        action={
          personId &&
          volunteer &&
          !self &&
          onPersonUpdated &&
          (canManageOperations || canWriteContent || canManageFundraising) ? (
            <PersonRoleControl
              canManageFundraising={canManageFundraising}
              canManageOperations={canManageOperations}
              canWriteContent={canWriteContent}
              onPersonUpdated={handlePersonUpdated}
              person={volunteer}
            />
          ) : undefined
        }
        title={(() => {
          if (self) {
            return "My volunteer profile";
          }
          if (personId) {
            return `Manage ${volunteer ? formatName(volunteer) : "person"}`;
          }
          return "Add person";
        })()}
      />
      {personId && volunteer && !self && (
        <div aria-label="Volunteer sections" class="border-b border-slate-200" role="tablist">
          <Button
            variant="tab"
            aria-controls="volunteer-profile-panel"
            aria-selected={visibleActiveTab === "profile"}
            id="volunteer-profile-tab"
            onClick={() => navigateToTab("profile")}
            role="tab"
            type="button"
          >
            Profile
          </Button>
          {canViewTimeEntries && (
            <Button
              variant="tab"
              aria-controls="volunteer-time-entries-panel"
              aria-selected={activeTab === "time-entries"}
              id="volunteer-time-entries-tab"
              onClick={() => navigateToTab("time-entries")}
              role="tab"
              type="button"
            >
              Time entries
            </Button>
          )}
          {canViewBadges && (
            <Button
              variant="tab"
              aria-controls="volunteer-badges-panel"
              aria-selected={visibleActiveTab === "badges"}
              id="volunteer-badges-tab"
              onClick={() => navigateToTab("badges")}
              role="tab"
              type="button"
            >
              Badges
            </Button>
          )}
          <Button
            variant="tab"
            aria-controls="volunteer-notes-files-panel"
            aria-selected={visibleActiveTab === "notes-files"}
            id="volunteer-notes-files-tab"
            onClick={() => navigateToTab("notes-files")}
            role="tab"
            type="button"
          >
            Notes &amp; files
          </Button>
        </div>
      )}
      <div
        aria-labelledby={canViewNotesFiles ? "volunteer-profile-tab" : undefined}
        class={canViewNotesFiles ? "space-y-6" : ""}
        hidden={personId !== undefined && !self && visibleActiveTab !== "profile"}
        id={canViewNotesFiles ? "volunteer-profile-panel" : undefined}
        role={canViewNotesFiles ? "tabpanel" : undefined}
      >
        <AdminCard class="max-w-4xl space-y-5">
          {error && (
            <Notice role="alert" tone="warning">
              <ErrorContent error={error} />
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
                  {textField("alternatePhone", "Alternate phone", "tel")}
                </div>
                {!self && (
                  <label class="block space-y-1.5 text-sm font-medium">
                    <span>Status</span>
                    <select
                      class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                      value={values.status ?? "active"}
                      onChange={(event) =>
                        updateValues((current) => ({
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
                        updateValues((current) => ({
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
                    <p class="text-sm text-slate-600">
                      Household members can be added from the person details form after saving.
                    </p>
                  )}
                </section>
              )}
              <Button variant="primary" disabled={busy}>
                {(() => {
                  if (busy) {
                    return "Saving…";
                  }
                  if (self) {
                    return "Save my profile";
                  }
                  return "Save volunteer";
                })()}
              </Button>
            </form>
          )}
          {volunteer && <AuditMetadata audit={volunteer} />}
        </AdminCard>
      </div>
      {canViewBadges && personId && volunteer && (
        <div
          aria-labelledby="volunteer-badges-tab"
          hidden={visibleActiveTab !== "badges"}
          id="volunteer-badges-panel"
          role="tabpanel"
        >
          <VolunteerBadgePanel
            personId={personId}
            displayName={formatName(volunteer)}
            isActive={volunteer.status === "active"}
          />
        </div>
      )}
      {canViewNotesFiles && (
        <div
          aria-labelledby="volunteer-notes-files-tab"
          hidden={visibleActiveTab !== "notes-files"}
          id="volunteer-notes-files-panel"
          role="tabpanel"
        >
          {visibleActiveTab === "notes-files" && personId && (
            <EntityNotesAndFilesPanel entityId={personId} entityType="person" />
          )}
        </div>
      )}
      {canViewTimeEntries && (
        <div
          aria-labelledby="volunteer-time-entries-tab"
          hidden={visibleActiveTab !== "time-entries"}
          id="volunteer-time-entries-panel"
          role="tabpanel"
        >
          {visibleActiveTab === "time-entries" && personId && (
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
