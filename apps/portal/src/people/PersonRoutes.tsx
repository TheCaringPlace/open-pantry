import { route } from "preact-router";
import { useQuery } from "@tanstack/preact-query";
import { ErrorContent, Button, Notice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import PersonFormPage from "./PersonFormPage.js";
import { getPerson } from "./api.js";
import { personTabPath, type PersonTab } from "./personPaths.js";
import { useRecentItem } from "../home/useRecentItem.js";
import { EntityNotesAndFilesPanel } from "../components/EntityNotesAndFilesPanel.js";
import type { Person, PersonRole } from "@thecaringplace/open-pantry-contracts";
import { usePortalAuth } from "../auth/PortalAuthContext.js";

export function PersonCreateRoute() {
  const { hasPermission } = usePortalAuth();
  const canManageOperations = hasPermission("manageOperations");
  const canManageFundraising = hasPermission("manageFundraising");
  const canWriteContent = hasPermission("writeContent");
  const initialRole = new URLSearchParams(window.location.search).get("role");
  const canManageRole: Record<PersonRole, boolean> = {
    client: canWriteContent || canManageOperations,
    volunteer: canManageOperations,
    donor: canManageFundraising,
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
  return <PersonFormPage {...(validRole ? { initialRole: validRole } : {})} />;
}

export function PersonDetailsRoute({
  personId,
  visitId,
  tab = "profile",
}: {
  personId: string;
  visitId?: string;
  tab?: PersonTab;
}) {
  const { hasPermission } = usePortalAuth();
  const canManageOperations = hasPermission("manageOperations");
  const canManageFundraising = hasPermission("manageFundraising");
  const canReadContent = hasPermission("readContent") || hasPermission("writeContent");
  const canWriteContent = hasPermission("writeContent");
  const personPath = personTabPath(personId);
  useRecentItem({
    type: "person",
    id: personId,
    link: personPath,
  });
  const personQuery = useQuery({
    queryKey: ["people", personId],
    queryFn: () => getPerson(personId),
  });
  const person = personQuery.data;

  if (personQuery.isPending) {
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
  if (!person || personQuery.isError) {
    return (
      <>
        <a class="text-sm font-semibold text-brand-primary hover:underline" href="/portal/people">
          ← All People
        </a>
        <PageHeading title="Manage person" />
        <Notice role="alert" tone="warning">
          <ErrorContent
            error={personQuery.error instanceof Error ? personQuery.error : "Person not found."}
          />
        </Notice>
      </>
    );
  }

  const canManageClientProfile = canReadContent || canManageOperations;
  const hasClientRole = person.roles.includes("client") && canManageClientProfile;
  const hasDonorRole = person.roles.includes("donor") && canManageFundraising;

  if (!hasClientRole && !hasDonorRole && !canManageOperations) {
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

  if (!canWriteContent && !canManageOperations) {
    const showNotesFiles = tab === "notes-files";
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
              aria-selected={!showNotesFiles}
              id="person-readonly-details-tab"
              onClick={() => {
                if (showNotesFiles) {
                  route(personPath);
                }
              }}
              role="tab"
              type="button"
              variant="tab"
            >
              Details
            </Button>
            <Button
              aria-controls="person-readonly-notes-files-panel"
              aria-selected={showNotesFiles}
              id="person-readonly-notes-files-tab"
              onClick={() => {
                if (!showNotesFiles) {
                  route(personTabPath(personId, "notes-files"));
                }
              }}
              role="tab"
              type="button"
              variant="tab"
            >
              Notes &amp; files
            </Button>
          </div>
          <div
            aria-labelledby="person-readonly-details-tab"
            hidden={showNotesFiles}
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
            hidden={!showNotesFiles}
            id="person-readonly-notes-files-panel"
            role="tabpanel"
          >
            {showNotesFiles && <EntityNotesAndFilesPanel entityId={personId} entityType="person" />}
          </div>
        </div>
      </>
    );
  }

  return <PersonFormPage personId={personId} tab={tab} {...(visitId ? { visitId } : {})} />;
}

function formatPersonName(person: Person) {
  return (
    [person.firstName, person.middleName, person.lastName].filter(Boolean).join(" ") || "Person"
  );
}
