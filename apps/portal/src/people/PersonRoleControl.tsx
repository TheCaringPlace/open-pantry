import { useState } from "preact/hooks";
import { useMutation, useQuery } from "@tanstack/preact-query";
import { getQueryError } from "@thecaringplace/open-pantry-query";
import type { Person, PersonRole } from "@thecaringplace/open-pantry-contracts";
import { updatePerson } from "./api.js";
import { listTimeEntries } from "../time-entries/api.js";
import { listVisits } from "../visits/api.js";
import { listDonationsPage } from "../donations/api.js";
import { ActionMenu, ErrorContent, Button } from "@thecaringplace/open-pantry-ui";
import { Plus, X } from "lucide-preact";
import { usePortalAuth } from "../auth/PortalAuthContext.js";
import type { ComponentChildren } from "preact";

export function PersonRoleControl({
  person,
  onPersonUpdated,
  actions,
}: {
  person: Person;
  onPersonUpdated: (person: Person) => void;
  actions?: ComponentChildren;
}) {
  const { hasPermission } = usePortalAuth();
  const canManageOperations = hasPermission("manageOperations");
  const canManageFundraising = hasPermission("manageFundraising");
  const canWriteContent = hasPermission("writeContent");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const [showAddOptions, setShowAddOptions] = useState(false);
  const manageableRoles: PersonRole[] = [
    ...(canWriteContent || canManageOperations ? (["client"] as const) : []),
    ...(canManageOperations ? (["volunteer"] as const) : []),
    ...(canManageFundraising || canManageOperations ? (["donor"] as const) : []),
  ];
  const hasClientRole = person.roles.includes("client") && manageableRoles.includes("client");
  const hasVolunteerRole =
    person.roles.includes("volunteer") && manageableRoles.includes("volunteer");
  const hasDonorRole = person.roles.includes("donor") && manageableRoles.includes("donor");
  const roleLabels: Record<PersonRole, string> = {
    client: "Client",
    volunteer: "Volunteer",
    donor: "Donor",
  };

  const availabilityQuery = useQuery({
    queryKey: [
      "person-role-availability",
      person.id,
      hasClientRole,
      hasVolunteerRole,
      hasDonorRole,
    ],
    enabled: hasClientRole || hasVolunteerRole || hasDonorRole,
    queryFn: async () => {
      const checks: Array<Promise<[PersonRole, boolean]>> = [];
      if (hasClientRole) {
        checks.push(
          listVisits({ clientId: person.id, cursor: null, search: null, pageSize: 1 }).then(
            ({ items }): [PersonRole, boolean] => ["client", items.length === 0],
          ),
        );
      }
      if (hasVolunteerRole) {
        checks.push(
          listTimeEntries({ personId: person.id, cursor: null, search: null, pageSize: 1 }).then(
            ({ items }): [PersonRole, boolean] => ["volunteer", items.length === 0],
          ),
        );
      }
      if (hasDonorRole) {
        checks.push(
          listDonationsPage({ cursor: null, search: null, pageSize: 1 }, undefined, person.id).then(
            ({ items }): [PersonRole, boolean] => ["donor", items.length === 0],
          ),
        );
      }
      return Object.fromEntries(await Promise.all(checks));
    },
  });
  const checking = availabilityQuery.isPending;
  const availabilityError = getQueryError(
    availabilityQuery.error,
    availabilityQuery.isError,
    "Unable to check role history.",
  );
  const changeRoleMutation = useMutation({
    mutationFn: async ({ role, add }: { role: PersonRole; add: boolean }) => {
      const roles = add
        ? [...new Set([...person.roles, role])]
        : person.roles.filter((currentRole) => currentRole !== role);
      return updatePerson(person.id, {
        roles,
        ...(add && role === "volunteer" && !person.status ? { status: "active" } : {}),
      });
    },
    onSuccess: onPersonUpdated,
  });
  const roleAvailability = availabilityQuery.data ?? {};

  const allRoles: PersonRole[] = ["client", "volunteer", "donor"];
  const addableRoles = allRoles.filter(
    (role) => !person.roles.includes(role) && manageableRoles.includes(role),
  );
  const hasActions = actions !== null && actions !== undefined;

  async function changeRole(role: PersonRole, add: boolean) {
    setBusy(true);
    setError(null);
    try {
      await changeRoleMutation.mutateAsync({ role, add });
    } catch (cause) {
      setError(cause instanceof Error ? cause : "Unable to update participation roles.");
    } finally {
      setBusy(false);
    }
  }

  function removalReason(role: PersonRole) {
    if (!manageableRoles.includes(role)) {
      const accessReasonByRole: Record<PersonRole, string> = {
        client: "Content write access is required to manage the client role.",
        volunteer: "Operations access is required to manage the volunteer role.",
        donor: "Fundraising access is required to manage the donor role.",
      };
      return accessReasonByRole[role];
    }
    if (person.roles.length === 1) {
      return "A person must have at least one role.";
    }
    if (checking) {
      return "Checking for related entries…";
    }
    if (roleAvailability[role] === undefined) {
      return "Unable to verify related entries; try again later.";
    }
    if (!roleAvailability[role]) {
      const removalReasonByRole: Record<PersonRole, string> = {
        client: "This client has visits and the role cannot be removed.",
        volunteer: "This volunteer has time entries and the role cannot be removed.",
        donor: "This donor has donations and the role cannot be removed.",
      };
      return removalReasonByRole[role];
    }
    if (role === "volunteer" && person.userId) {
      return "Unlink the associated account before removing the volunteer role.";
    }
    return null;
  }

  return (
    <section aria-label="Participation roles" class="space-y-2">
      <div class="flex flex-wrap items-center justify-end gap-2">
        <span class="text-sm font-medium text-slate-700">Roles</span>
        {person.roles.map((role) => {
          const reason = removalReason(role);
          return (
            <span
              class="inline-flex items-center gap-1 rounded-full bg-brand-primary/10 pl-2.5 pr-0.5 text-xs font-medium leading-none text-brand-primary"
              key={role}
            >
              {roleLabels[role]}
              <Button
                aria-label={
                  reason ? `${roleLabels[role]} role: ${reason}` : `Remove ${roleLabels[role]} role`
                }
                disabled={busy || reason !== null}
                onClick={() => void changeRole(role, false)}
                size="compact-icon"
                title={reason ?? `Remove ${roleLabels[role]} role`}
                type="button"
                variant="plain"
              >
                <X aria-hidden="true" size={18} />
              </Button>
            </span>
          );
        })}
        {(hasActions || addableRoles.length > 0) && (
          <ActionMenu>
            {hasActions && <div class="space-y-0.5">{actions}</div>}
            {hasActions && addableRoles.length > 0 && (
              <div class="my-1 border-t border-slate-200" />
            )}
            {addableRoles.length > 0 && (
              <div>
                <Button
                  aria-expanded={showAddOptions}
                  class="w-full justify-start rounded-md px-3 text-sm text-slate-800 hover:bg-slate-100"
                  disabled={busy}
                  onClick={() => setShowAddOptions((visible) => !visible)}
                  type="button"
                  variant="quiet"
                >
                  <Plus aria-hidden="true" size={16} />
                  Add role
                </Button>
                {showAddOptions && (
                  <div class="mt-0.5 space-y-0.5 pl-3">
                    {addableRoles.map((role) => (
                      <Button
                        class="w-full justify-start rounded-md px-3 text-sm text-slate-800 hover:bg-slate-100"
                        disabled={busy}
                        key={role}
                        onClick={() => {
                          setShowAddOptions(false);
                          void changeRole(role, true);
                        }}
                        type="button"
                        variant="quiet"
                      >
                        {roleLabels[role]}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </ActionMenu>
        )}
      </div>
      {(error || availabilityError) && (
        <div class="text-sm text-red-700" role="alert">
          <ErrorContent error={error ?? availabilityError} />
        </div>
      )}
    </section>
  );
}
