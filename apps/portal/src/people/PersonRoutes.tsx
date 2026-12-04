import { useEffect, useState } from "preact/hooks";
import type { Person } from "@thecaringplace/open-pantry-contracts";
import { Button, Notice, PrimaryActionLink } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import ClientFormPage from "../clients/ClientFormPage.js";
import VolunteerFormPage from "../volunteers/VolunteerFormPage.js";
import { getPerson } from "./api.js";

type PersonPermissions = {
  canManageOperations: boolean;
  canManageUsers: boolean;
  canReadContent: boolean;
  canWriteContent: boolean;
};

export function PersonCreateRoute(permissions: PersonPermissions) {
  const initialRole = new URLSearchParams(window.location.search).get("role");
  if (initialRole === "volunteer" && permissions.canManageOperations) {
    return <VolunteerFormPage {...permissions} />;
  }
  if (
    initialRole === "client" &&
    (permissions.canWriteContent || permissions.canManageOperations)
  ) {
    return <ClientFormPage {...permissions} />;
  }
  if (initialRole !== null) {
    return (
      <>
        <PageHeading title="Add a person" />
        <Notice role="alert" tone="warning">
          You do not have permission to create a person with that role.
        </Notice>
      </>
    );
  }
  return (
    <>
      <PageHeading title="Add a person" />
      <section aria-label="Choose a person role" class="grid gap-4 md:grid-cols-2">
        {(permissions.canWriteContent || permissions.canManageOperations) && (
          <AdminCard class="space-y-4">
            <h2 class="text-lg font-semibold">Client</h2>
            <p class="text-sm text-slate-600">
              Start with client details. You can also add a volunteer role to this person.
            </p>
            <PrimaryActionLink href="/portal/people/new?role=client">Continue</PrimaryActionLink>
          </AdminCard>
        )}
        {permissions.canManageOperations && (
          <AdminCard class="space-y-4">
            <h2 class="text-lg font-semibold">Volunteer</h2>
            <p class="text-sm text-slate-600">
              Start with volunteer details. You can also add a client role to this person.
            </p>
            <PrimaryActionLink href="/portal/people/new?role=volunteer">Continue</PrimaryActionLink>
          </AdminCard>
        )}
      </section>
    </>
  );
}

export function PersonDetailsRoute({
  personId,
  ...permissions
}: PersonPermissions & { personId: string }) {
  const [person, setPerson] = useState<Person | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<"client" | "volunteer">("client");

  useEffect(() => {
    let active = true;
    void getPerson(personId)
      .then((record) => {
        if (active) {
          setPerson(record);
          setRole(record.roles.includes("client") ? "client" : "volunteer");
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
        <PageHeading title="Person" />
        <output>Loading person…</output>
      </>
    );
  }
  if (!person || error) {
    return (
      <>
        <PageHeading title="Person" />
        <Notice role="alert" tone="warning">
          {error ?? "Person not found."}
        </Notice>
      </>
    );
  }

  const hasClientRole = person.roles.includes("client");
  const hasVolunteerRole = person.roles.includes("volunteer");
  const showRoleTabs = permissions.canManageOperations && hasClientRole && hasVolunteerRole;
  const activeRole = showRoleTabs ? role : hasClientRole ? "client" : "volunteer";

  return (
    <>
      <PageHeading title="Person" />
      <a class="text-sm font-semibold text-brand-primary hover:underline" href="/portal/people">
        ← All people
      </a>
      {showRoleTabs && (
        <div aria-label="Person roles" class="border-b border-slate-200" role="tablist">
          <Button
            variant="tab"
            aria-selected={activeRole === "client"}
            onClick={() => setRole("client")}
            role="tab"
            type="button"
          >
            Client details
          </Button>
          <Button
            variant="tab"
            aria-selected={activeRole === "volunteer"}
            onClick={() => setRole("volunteer")}
            role="tab"
            type="button"
          >
            Volunteer details
          </Button>
        </div>
      )}
      {activeRole === "client" ? (
        <ClientFormPage {...permissions} clientId={personId} />
      ) : (
        <VolunteerFormPage {...permissions} personId={personId} />
      )}
    </>
  );
}
