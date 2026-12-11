import { useEffect, useState } from "preact/hooks";
import type { Person } from "@thecaringplace/open-pantry-contracts";
import { Button, Notice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import PersonFormPage from "./PersonFormPage.js";
import { getPerson } from "./api.js";
import { useRecentItem } from "../home/useRecentItem.js";
import { EntityNotesAndFilesPanel } from "../components/EntityNotesAndFilesPanel.js";
import type { PersonRole } from "@thecaringplace/open-pantry-contracts";

type PersonPermissions = {
  canManageOperations: boolean;
  canManageUsers: boolean;
  canManageFundraising: boolean;
  canReadContent: boolean;
  canWriteContent: boolean;
};

export function PersonCreateRoute(permissions: PersonPermissions) {
  const initialRole = new URLSearchParams(window.location.search).get("role");
  const canManageRole: Record<PersonRole, boolean> = {
    client: permissions.canWriteContent || permissions.canManageOperations,
    volunteer: permissions.canManageOperations,
    donor: permissions.canManageFundraising,
  };
  const validRole =
    initialRole === "client" || initialRole === "volunteer" || initialRole === "donor"
      ? initialRole
      : null;
  if (initialRole !== null && (!validRole || !canManageRole[validRole])) {
    return (
      <>
        <PageHeading title="Add a person" />
        <Notice role="alert" tone="warning">
          You do not have permission to create a person with that role.
        </Notice>
      </>
    );
  }
  return <PersonFormPage {...permissions} {...(validRole ? { initialRole: validRole } : {})} />;
}

export function PersonDetailsRoute({
  personId,
  visitId,
  initialTab = "profile",
  ...permissions
}: PersonPermissions & {
  personId: string;
  visitId?: string;
  initialTab?:
    | "profile"
    | "visits"
    | "history-eligibility"
    | "notes-files"
    | "time-entries"
    | "badges"
    | "donations";
}) {
  const personPath = `/portal/people/${encodeURIComponent(personId)}`;
  useRecentItem({
    type: "person",
    id: personId,
    link: personPath,
  });
  const [person, setPerson] = useState<Person | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [readOnlyTab, setReadOnlyTab] = useState<"details" | "notes-files">(
    initialTab === "notes-files" ? "notes-files" : "details",
  );

  useEffect(() => {
    let active = true;
    void getPerson(personId)
      .then((record) => {
        if (active) {
          setPerson(record);
        }
        return record;
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Unable to load person.");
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
  }, [personId]);

  if (loading) {
    return (
      <>
        <a class="text-sm font-semibold text-brand-primary hover:underline" href="/portal/people">
          ← All People
        </a>
        <PageHeading title="Manage person" />
        <output>Loading person…</output>
      </>
    );
  }
  if (!person || error) {
    return (
      <>
        <a class="text-sm font-semibold text-brand-primary hover:underline" href="/portal/people">
          ← All People
        </a>
        <PageHeading title="Manage person" />
        <Notice role="alert" tone="warning">
          {error ?? "Person not found."}
        </Notice>
      </>
    );
  }

  const canManageClientProfile = permissions.canReadContent || permissions.canManageOperations;
  const hasClientRole = person.roles.includes("client") && canManageClientProfile;
  const hasDonorRole = person.roles.includes("donor") && permissions.canManageFundraising;

  if (!hasClientRole && !hasDonorRole && !permissions.canManageOperations) {
    return (
      <>
        <a class="text-sm font-semibold text-brand-primary hover:underline" href="/portal/people">
          ← All People
        </a>
        <PageHeading title="Manage person" />
        <output class="block rounded-lg border border-sky-200 bg-sky-50 p-4 text-sky-900">
          This person no longer has a role you can manage.
        </output>
      </>
    );
  }

  if (!permissions.canWriteContent && !permissions.canManageOperations) {
    return (
      <>
        <PageHeading title={formatPersonName(person)} />
        <div class="space-y-6">
          <div
            aria-label="Person sections"
            class="flex flex-wrap border-b border-slate-200"
            role="tablist"
          >
            <Button
              aria-controls="person-readonly-details-panel"
              aria-selected={readOnlyTab === "details"}
              id="person-readonly-details-tab"
              onClick={() => setReadOnlyTab("details")}
              role="tab"
              type="button"
              variant="tab"
            >
              Details
            </Button>
            <Button
              aria-controls="person-readonly-notes-files-panel"
              aria-selected={readOnlyTab === "notes-files"}
              id="person-readonly-notes-files-tab"
              onClick={() => setReadOnlyTab("notes-files")}
              role="tab"
              type="button"
              variant="tab"
            >
              Notes &amp; files
            </Button>
          </div>
          <div
            aria-labelledby="person-readonly-details-tab"
            hidden={readOnlyTab !== "details"}
            id="person-readonly-details-panel"
            role="tabpanel"
          >
            <AdminCard class="max-w-7xl space-y-3">
              <h2 class="text-lg font-semibold">Person details</h2>
              <p>{person.roles.join(" · ") || "Person"}</p>
              {person.email && <p>{person.email}</p>}
              {person.phone && <p>{person.phone}</p>}
            </AdminCard>
          </div>
          <div
            aria-labelledby="person-readonly-notes-files-tab"
            hidden={readOnlyTab !== "notes-files"}
            id="person-readonly-notes-files-panel"
            role="tabpanel"
          >
            {readOnlyTab === "notes-files" && (
              <EntityNotesAndFilesPanel entityId={personId} entityType="person" />
            )}
          </div>
        </div>
      </>
    );
  }

  return (
    <PersonFormPage
      {...permissions}
      initialTab={initialTab}
      onPersonUpdated={setPerson}
      personId={personId}
      {...(visitId ? { initialVisitId: visitId } : {})}
    />
  );
}

function formatPersonName(person: Person) {
  return (
    [person.firstName, person.middleName, person.lastName].filter(Boolean).join(" ") || "Person"
  );
}
